import { HomeHero } from "@/components/site/HomeHero";
import { FaqSection, FeaturesSection } from "@/components/site/HomeSections";
import { HistorySection } from "@/components/transfer/HistorySection";

/**
 * The whole page, in order: hero with the transfer card, "Recent transfers"
 * (this tab's history, hidden until the first transfer), "Why Beam", FAQ.
 * Nothing here reads from the database.
 */
export default function HomePage() {
  return (
    <>
      <HomeHero />
      <HistorySection />
      <FeaturesSection />
      <FaqSection />
    </>
  );
}
