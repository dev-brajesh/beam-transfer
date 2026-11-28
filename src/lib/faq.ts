export interface FaqEntry {
  q: string;
  a: string;
}

export const FAQ: FaqEntry[] = [
  {
    q: "How do I receive files on another device?",
    a: "Open this website on the other device, tap Receive, type the 6-digit code and press Receive files. The file is sent straight from the sender's device to yours and downloads automatically. On a phone you can also scan the QR code on the sender's screen.",
  },
  {
    q: "Do both tabs need to stay open?",
    a: "For a code transfer, yes. Files travel directly from one device to the other and are never stored on a server, so the sender's tab has to stay open until the download finishes. If that doesn't suit you, send with a link instead.",
  },
  {
    q: "Do I need an account?",
    a: "No. There is nothing to sign up for. Pick your files, share the code. Beam is free for everyone, with the same limits for all.",
  },
  {
    q: "How long does the code work?",
    a: "A code accepts devices for 10 minutes after it is created. After that it stops working and you need a new one, which takes one tap.",
  },
  {
    q: "How big can a transfer be?",
    a: "Up to 10 GB and 1,000 files in one transfer, free. Large files are sent in small pieces, so the connection stays stable.",
  },
  {
    q: "Are my files safe?",
    a: "With a code, files travel directly between the two devices over an encrypted connection and never touch our servers. Only someone who has the code can connect, and codes expire after 10 minutes.",
  },
];

export const HELP_SECTIONS: { title: string; items: FaqEntry[] }[] = [
  {
    title: "Sending files",
    items: [
      FAQ[2],
      FAQ[4],
      {
        q: "Which file types can I send?",
        a: "All of them. Documents, photos, videos, archives, design files, anything. Files are never compressed or converted, so the receiver gets exactly what you selected.",
      },
      {
        q: "Can I send a whole folder?",
        a: "Select all files inside the folder (Ctrl/Cmd + A in the file picker) and send them together. The receiver can save them one by one or all at once.",
      },
      {
        q: "Can I send the same files to a second device?",
        a: "Yes. The code keeps working for 10 minutes, so another device can enter it after the first transfer finishes.",
      },
    ],
  },
  {
    title: "Receiving on another device",
    items: [
      FAQ[0],
      FAQ[1],
      {
        q: "It says no device is sharing with this code.",
        a: "The sender's tab may have been closed, the 10 minutes may be over, or a digit may be mistyped. Check with the sender and ask for a fresh code if needed.",
      },
      {
        q: "It keeps saying it is connecting.",
        a: "Strict corporate firewalls and some public networks can block direct connections between devices. Switching the receiving device to mobile data usually solves it, or ask the sender for a link instead.",
      },
      {
        q: "Where does the download go?",
        a: "To the normal downloads folder of that device, the same as any other download. If nothing appears, tap Save on the received file.",
      },
    ],
  },
  {
    title: "Links",
    items: [
      {
        q: "When should I use a link instead of a code?",
        a: "Use a link when the other person isn't ready right away, or when you want to close your own tab. Link transfers are stored for the chosen period, up to 7 days.",
      },
      {
        q: "Can I change a link after creating it?",
        a: "Yes. Open it from this tab's History while it is still active to change the validity period, the download limit or the message. You can also delete the transfer at any time.",
      },
    ],
  },
  {
    title: "Security & privacy",
    items: [
      FAQ[5],
      {
        q: "What if a direct connection isn't possible?",
        a: "The encrypted traffic is relayed through a fallback server that cannot read it. If that also fails, use a link.",
      },
    ],
  },
];
