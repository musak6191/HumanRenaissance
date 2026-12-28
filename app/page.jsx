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
  if (name === "handshake") {
    return <svg className="landing-feature-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M22 7.99995H20M20 7.99995H19C17 6.00173 14 3.99974 12 5.99995M20 7.99995V15.9999M12 5.99995L8.99956 9.00158C8.9202 9.08097 8.88052 9.12066 8.84859 9.1558C8.15499 9.91889 8.15528 11.0842 8.84927 11.847C8.88121 11.8821 8.92098 11.9218 9.00031 12.0011C9.07967 12.0804 9.11936 12.1201 9.15449 12.152C9.91743 12.8453 11.0824 12.8452 11.8451 12.1516C11.8802 12.1197 11.9199 12.08 11.9992 12.0007L12.9996 11.0003M12 5.99995C10 3.99974 7 6.0018 5 8.00001H4M2 8.00001H4M4 8.00001V15.9999M20 15.9999V18.9999H22M20 15.9999H17.1716M15 12.9999L16.5 14.4999C16.5796 14.5796 16.6195 14.6194 16.6515 14.6547C17.3449 15.4175 17.3449 16.5824 16.6515 17.3452C16.6195 17.3805 16.5796 17.4203 16.5 17.4999C16.4204 17.5795 16.3805 17.6194 16.3453 17.6515C15.5824 18.3449 14.4176 18.3449 13.6547 17.6515C13.6195 17.6194 13.5796 17.5795 13.5 17.4999L13 16.9999C12.4548 17.5452 12.1821 17.8178 11.888 17.9636C11.3285 18.2408 10.6715 18.2408 10.112 17.9636C9.81788 17.8178 9.54525 17.5452 9 16.9999C8.31085 17.9188 6.89563 17.7912 6.38197 16.7639L6 15.9999H4M4 15.9999V18.9999H2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (name === "watch") {
    return <svg className="landing-feature-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21C16.9706 21 21 16.9706 21 12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21Z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /><path d="M12 6V12M16.24 16.24L12 12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  }
  if (name === "brush") {
    return <svg className="landing-feature-icon" viewBox="0 -2 32 32" fill="currentColor" aria-hidden="true"><path d="M128.735,157.585 L116.047,170.112 L114.65,168.733 L127.339,156.206 C127.725,155.825 128.35,155.825 128.735,156.206 C129.121,156.587 129.121,157.204 128.735,157.585 L128.735,157.585 Z M112.556,173.56 C112.427,173.433 111.159,172.181 111.159,172.181 L113.254,170.112 L114.65,171.491 L112.556,173.56 L112.556,173.56 Z M110.461,178.385 C109.477,179.298 105.08,181.333 102.491,179.36 C102.491,179.36 103.392,178.657 104.074,177.246 C105.703,172.919 109.763,173.56 109.763,173.56 L111.159,174.938 C111.173,174.952 112.202,176.771 110.461,178.385 L110.461,178.385 Z M130.132,154.827 C128.975,153.685 127.099,153.685 125.942,154.827 L108.764,171.788 C106.661,171.74 103.748,172.485 102.491,176.603 C101.53,178.781 99,178.671 99,178.671 C104.253,184.498 110.444,181.196 111.857,179.764 C113.1,178.506 113.279,176.966 113.146,175.734 L130.132,158.964 C131.289,157.821 131.289,155.969 130.132,154.827 L130.132,154.827 Z" transform="translate(-99 -154)" /></svg>;
  }
  return (
    <svg className="landing-feature-icon" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" aria-hidden="true">
      <circle cx="18" cy="16" r="5" /><circle cx="32" cy="18" r="4" /><path d="M7 36v-3a11 11 0 0 1 22 0v3H7Zm23-11a9 9 0 0 1 11 9v2H32" />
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
            src="/HumanRenaissanceHeader.webp"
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
