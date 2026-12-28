import Image from "next/image";
import Link from "next/link";

const features = [
  {
    icon: "♧",
    title: "Art Groups",
    description: "Artists can gather in communities based on their art style, where they have easier access to commissions, be social and even battle other art groups.",
  },
  {
    icon: "♢",
    title: "Fusion Commissions",
    description: "Commissioners can pick two completely different artist profiles, so they take on a single commission together, creating new works of art.",
  },
  {
    icon: "♧",
    title: "Retainer",
    description: "Retainers are recurring commissions with the same art group, where each commission will be completed by a different art group member.",
  },
  {
    icon: "●",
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

export default function LandingPage() {
  return (
    <main className="landing-page">
      <header className="landing-mark" aria-label="Human Renaissance">H</header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <h1>Rethink<br /><span className="landing-hero-highlight">with art</span></h1>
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
          <p>Write prompts, that work as commission instructions for other artists. Define many more details, like which artstyle you want, what this is for etc. For Artists, you can gather in communities, which can help you get easier access to commissions.</p>
          <SignInLink className="landing-inline-sign-in" />
        </div>
      </section>

      <section className="landing-features" aria-labelledby="landing-features-title">
        <p className="landing-eyebrow">Collaboration shaped new</p>
        <h2 id="landing-features-title">Four new ways to experiment and create brand new art</h2>
        <div className="landing-feature-grid">
          {features.map((feature) => (
            <article className="landing-feature-card" key={feature.title}>
              <span className="landing-feature-icon" aria-hidden="true">{feature.icon}</span>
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
