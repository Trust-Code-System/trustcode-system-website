import { ArrowUp } from "./icons";
import { FooterLineList } from "./footer-line-list";
import { ReplayEntrance } from "./experience/site-curtain";
import { Logo } from "./logo";
import { site, social } from "@/content/site";
import { AnalyticsSettingsButton } from "./google-analytics";
const footerLinks = [
  {
    title: "EXPLORE",
    items: [
      ["Selected work", "/work"],
      ["Our expertise", "/services"],
      ["The studio", "/about"],
      ["Our process", "/process"],
    ],
  },
  {
    title: "DISCOVER",
    items: [
      ["Insights", "/insights"],
      ["Pricing", "/services#pricing"],
      ["Start a project", "/estimate"],
      ["Privacy", "/privacy"],
    ],
  },
  {
    title: "SAY HELLO",
    items: [
      [site.email, `mailto:${site.email}`],
      ["GitHub", social.github],
      ["LinkedIn", social.linkedin],
      ["WhatsApp", site.whatsapp],
    ],
  },
];
export function Footer() {
  return (
    <footer className="experience-footer">
      <div className="experience-container">
        <div className="footer-top">
          <div className="footer-brand">
            <Logo />
            <p>
              Software you can stake your business on.
              <br />
              {site.locationStatement}
            </p>
          </div>
          <div className="footer-links">
            {footerLinks.map((g) => (
              <div key={g.title}>
                <h3>{g.title}</h3>
                <FooterLineList items={g.items} label={g.title} />
              </div>
            ))}
          </div>
        </div>
        <div className="footer-wordmark" aria-hidden>
          TrustCode<span style={{ color: "#345681" }}>.</span>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} TRUSTCODE SYSTEM LIMITED · RC 9713661
          </span>
          <span>THOUGHTFULLY DESIGNED. DEPENDABLY ENGINEERED.</span>
          <ReplayEntrance />
          <AnalyticsSettingsButton />
          <a href="#main">BACK TO TOP <ArrowUp /></a>
        </div>
      </div>
    </footer>
  );
}
