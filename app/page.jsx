import Image from "next/image";
import Link from "next/link";

const features = [
  {
    icon: "♧",
    icon: "group",
    title: "Art Groups",
    description: "Artists can gather in communities based on their art style, where they have easier access to commissions, be social and even battle other art groups.",
  },
  {
    icon: "♢",
    icon: "handshake",
    title: "Fusion Commissions",
    description: "Commissioners can pick two completely different artist profiles, so they take on a single commission together, creating new works of art.",
  },
  {
    icon: "♧",
    icon: "watch",
    title: "Retainer",
    description: "Retainers are recurring commissions with the same art group, where each commission will be completed by a different art group member.",
  },
  {
    icon: "●",
    icon: "brush",
    title: "Art Convention",
    description: "Art Conventions are private briefs only accessible to art groups, where the commissioner has chosen the commission can be sent to two art groups.",
  },
];

function SignInLink({ className = "" }) {
  return (
    <Link className={`landing-sign-in ${className}`} href="/register">
      Register now
    </Link>
  );
}

function FeatureIcon({ name }) {
  const common = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round", strokeWidth: 1.7 };

  return (
    <svg className="landing-feature-icon" viewBox="0 0 48 48" aria-hidden="true" {...common}>
      {name === "group" && <><circle cx="18" cy="16" r="5" /><circle cx="32" cy="18" r="4" /><path d="M7 36v-3a11 11 0 0 1 22 0v3H7Zm23-11a9 9 0 0 1 11 9v2H32" /></>}
      {name === "handshake" && <path d="m5 17 8-7 9 2 4-2 17 8-7 15-8 5-5-3-4 1-4-4-4-1-6-14Zm8-7-5 7m10 3 6-5a4 4 0 0 1 6 0l6 5-9 10a4 4 0 0 1-6 0l-5-5m-6-7 7-3m14 11 4 4m-9 0 4 4" />}
      {name === "watch" && <><circle cx="24" cy="25" r="15" /><path d="M18 3h12l2 7H16l2-7Zm-2 34h16l-2 8H18l-2-8Zm8-22v10l7 4" /></>}
      {name === "brush" && <><path d="m8 34 20-20 8 8-20 20H8v-8Zm20-20 4-5a5 5 0 0 1 7 7l-3 4M8 34c5 0 7 3 7 8" /></>}
    </svg>
  );
}

export default function LandingPage() {
  return (
    <main className="landing-page">
      <header className="landing-mark" aria-label="Human Renaissance">H</header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <h1><span className="landing-hero-highlight">Re</span>think the world with art</h1>
          <p>Human Renaissance - A freelance marketplace<br />platform to book artists for gigs.</p>
          <div className="landing-hero-actions">
            <SignInLink />
            <Link className="landing-hero-login" href="/login">
              Sign in
            </Link>
          </div>
        </div>
        <div className="landing-hero-image-frame">
          <Image
            className="landing-hero-image"
            src="/human-renaissance-header.png"
            alt="Artists rescuing one another at sea, in the style of a classical painting"
            width={1087}
            height={768}
            unoptimized
            priority
          />
        </div>
      </section>

      <section className="landing-intro" aria-labelledby="landing-intro-title">
        <div className="landing-prompt-card">
          <div className="landing-card-mark">H</div>
          <label htmlFor="landing-prompt">Write your <em>prompt</em>.</label>
          <small>This is what the freelancer will use to create your artwork.</small>
          <textarea id="landing-prompt" placeholder={'"I want a Studio Ghibli themed poster!"'} readOnly />
        </div>
        <div className="landing-intro-copy">
          <p className="landing-eyebrow">What is Human Renaissance</p>
          <h2 id="landing-intro-title">For the innovative</h2>
          <p>Write prompts, that work as commission instructions for other artists. Define many more details, like which artstyle you want, what this is for etc.<br />For Artists, you can gather in communities, which can help you get easier access to commissions.</p>
          <SignInLink className="landing-inline-sign-in" />
        </div>
      </section>

      <section className="landing-features" aria-labelledby="landing-features-title">
        <p className="landing-eyebrow">Collaboration shaped new</p>
        <h2 id="landing-features-title">Four new ways to experiment and create brand new art</h2>
        <div className="landing-feature-grid">
          {features.map((feature) => (
            <article className="landing-feature-card" key={feature.title}>
              <FeatureIcon name={feature.icon} />
              <h3>{feature.title}</h3>
              <div className="landing-rule" />
              <p>{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-mark">H</div>
        <h2>Paint the world in collaboration</h2>
        <p>Sign up and start now.</p>
        <SignInLink className="landing-footer-button" />
      </footer>
    </main>
  );
}
