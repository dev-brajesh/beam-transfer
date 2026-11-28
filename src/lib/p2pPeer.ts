import type Peer from "peerjs";
import type { DataConnection } from "peerjs";
import { TransferError, type Transport } from "./p2pEngine";

/**
 * PeerJS glue. PeerJS handles signalling (finding the other device for a
 * code) and the WebRTC connection, including STUN/TURN servers, so file data
 * travels straight between the two devices and never passes through Beam.
 *
 * Nothing in this module touches the browser at import time, so it is safe to
 * import from server-rendered components; PeerJS itself is loaded on demand.
 */

type PeerModule = typeof import("peerjs");

let pendingModule: Promise<PeerModule> | null = null;

/** Loads PeerJS on demand so it stays out of the first page download. */
export function loadPeerModule(): Promise<PeerModule> {
  pendingModule ??= import("peerjs");
  return pendingModule;
}

/** Marks connections as belonging to Beam, so unrelated PeerJS clients are ignored. */
export const P2P_APP = "beam";
/** PeerJS "raw": no (de)serialisation, strings and ArrayBuffers pass through untouched. */
const RAW_SERIALIZATION = "raw";
const SIGNAL_TIMEOUT_MS = 20_000;
const CONNECT_TIMEOUT_MS = 35_000;

export function supportsDirectTransfer(): boolean {
  return typeof window !== "undefined" && typeof window.RTCPeerConnection !== "undefined";
}

/** A real PeerJS room id: six digits, checked for uniqueness by the signalling server. */
export function randomCode(): string {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return String(100000 + (buffer[0] % 900000));
}

export function isPeerErrorType(error: unknown, type: string): boolean {
  return typeof error === "object" && error !== null && (error as { type?: unknown }).type === type;
}

/** Turns a PeerJS failure into one sentence a person can act on. */
export function describePeerError(error: unknown): string {
  const type = isPeerErrorType(error, "") ? "" : ((error as { type?: string } | null)?.type ?? "");
  switch (type) {
    case "peer-unavailable":
      return "No device is sharing with that code right now.";
    case "unavailable-id":
      return "That code is already in use.";
    case "network":
    case "server-error":
    case "socket-error":
    case "socket-closed":
      return "Couldn't reach the connection service. Check your internet connection and try again.";
    case "browser-incompatible":
      return "This browser can't make direct device-to-device connections.";
    case "webrtc":
      return "The direct connection couldn't be set up.";
    default:
      return "Something went wrong while connecting.";
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof TransferError) return error.message;
  const type = (error as { type?: unknown } | null)?.type;
  if (typeof type === "string") return describePeerError(error);
  return error instanceof Error && error.message ? error.message : "Something went wrong.";
}

function channelOf(connection: DataConnection): RTCDataChannel | null {
  const holder = connection as unknown as { dataChannel?: RTCDataChannel | null };
  return holder.dataChannel ?? null;
}

/** Adapts a PeerJS data connection (opened with "raw" serialisation) to the engine's Transport. */
export function toTransport(connection: DataConnection): Transport {
  const dataHandlers = new Set<(data: unknown) => void>();
  const closeHandlers = new Set<(reason?: unknown) => void>();
  let closed = false;

  const fireClose = (reason?: unknown) => {
    if (closed) return;
    closed = true;
    closeHandlers.forEach((handler) => handler(reason));
  };

  connection.on("data", (data: unknown) => {
    dataHandlers.forEach((handler) => handler(data));
  });
  connection.on("close", () => fireClose("The connection to the other device was closed."));
  connection.on("error", (event) => fireClose(describePeerError(event)));

  return {
    send(data) {
      const channel = channelOf(connection);
      if (closed || !channel || channel.readyState !== "open") {
        throw new TransferError("The connection to the other device is not open.", "closed");
      }
      if (typeof data === "string") channel.send(data);
      else channel.send(new Uint8Array(data));
    },
    get bufferedAmount() {
      return channelOf(connection)?.bufferedAmount ?? 0;
    },
    get open() {
      return !closed && channelOf(connection)?.readyState === "open";
    },
    onData(handler) {
      dataHandlers.add(handler);
      return () => {
        dataHandlers.delete(handler);
      };
    },
    onClose(handler) {
      closeHandlers.add(handler);
      return () => {
        closeHandlers.delete(handler);
      };
    },
    close() {
      try {
        connection.close();
      } catch {
        // Already closed.
      }
      fireClose("The connection was closed.");
    },
  };
}

export interface CodeHost {
  readonly code: string;
  close(): void;
}

export interface CodeHostEvents {
  /** A receiver opened a direct channel to this code. */
  onReceiver: (transport: Transport) => void;
  /** The link to the signalling service dropped or came back. Open transfers keep going either way. */
  onSignal?: (online: boolean) => void;
  /** A problem that doesn't stop the code from working. */
  onProblem?: (message: string) => void;
}

/**
 * Registers `code` as a live PeerJS id. Resolves once the signalling service
 * confirms it; rejects with a PeerJS error if the id is taken or the service
 * is unreachable.
 */
export async function openCodeHost(code: string, events: CodeHostEvents): Promise<CodeHost> {
  const { default: PeerConstructor } = await loadPeerModule();
  const peer: Peer = new PeerConstructor(code, { debug: 0 });

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new TransferError("The connection service didn't answer. Check your internet connection and try again.", "timeout"));
      }, SIGNAL_TIMEOUT_MS);
      peer.on("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      });
      peer.on("error", (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
    });
  } catch (error) {
    peer.destroy();
    throw error;
  }

  peer.on("error", (error) => events.onProblem?.(describePeerError(error)));
  peer.on("disconnected", () => {
    events.onSignal?.(false);
    try {
      peer.reconnect();
    } catch {
      // The peer was destroyed on purpose.
    }
  });
  peer.on("open", () => events.onSignal?.(true));
  peer.on("connection", (connection) => {
    const metadata = connection.metadata as { app?: string } | undefined;
    if (connection.type !== "data" || metadata?.app !== P2P_APP) {
      connection.close();
      return;
    }
    // "connection" fires when the signalling arrives, before the data channel is usable.
    const transport = toTransport(connection);
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      connection.close();
    }, CONNECT_TIMEOUT_MS);
    transport.onClose(() => {
      settled = true;
      clearTimeout(timer);
    });
    connection.on("open", () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      events.onReceiver(transport);
    });
  });

  return { code, close: () => peer.destroy() };
}

export interface CodeSession {
  transport: Transport;
  close(): void;
}

/**
 * Looks up `code` and opens a direct channel to the device that created it.
 * Resolves once data can flow; rejects with a readable reason otherwise.
 */
export async function joinWithCode(code: string): Promise<CodeSession> {
  const { default: PeerConstructor } = await loadPeerModule();
  const peer: Peer = new PeerConstructor({ debug: 0 });

  try {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const failWith = (error: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      };
      const timer = setTimeout(
        () => failWith(new TransferError("The connection service didn't answer. Check your internet connection and try again.", "timeout")),
        SIGNAL_TIMEOUT_MS,
      );
      peer.on("open", () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      });
      peer.on("error", failWith);
    });

    const connection = peer.connect(code, {
      reliable: true,
      serialization: RAW_SERIALIZATION,
      metadata: { app: P2P_APP },
    });
    const transport = toTransport(connection);

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (error?: TransferError) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(
        () => finish(new TransferError("The direct connection took too long to establish.", "timeout")),
        CONNECT_TIMEOUT_MS,
      );
      connection.on("open", () => finish());
      transport.onClose((reason) => finish(new TransferError(typeof reason === "string" ? reason : "The connection was closed.", "closed")));
      peer.on("error", (error) => {
        if (isPeerErrorType(error, "peer-unavailable")) {
          finish(new TransferError("No device is sharing with this code right now.", "not_found"));
        }
      });
    });

    return { transport, close: () => peer.destroy() };
  } catch (error) {
    peer.destroy();
    throw error;
  }
}
