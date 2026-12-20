import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Camera,
  Heart,
  ShieldCheck,
  Sprout,
  Film,
  Tv,
  Sparkles,
  Droplets,
} from "lucide-react";
import { BrandLogo } from "@/components/brand";
import { Button } from "@/components/ui/button";
export default function AboutNiblie() {
  return (
    <div className="landing">
      <nav className="landing-nav">
        <Link href="/" className="wordmark">
          <BrandLogo />
          <span className="brand-tag">a little closer</span>
        </Link>
        <div className="actions">
          <Link href="/demo">Explore the demo</Link>
          <Button asChild variant="outline">
            <Link href="/login">
              Sign in <ArrowRight size={16} />
            </Link>
          </Button>
        </div>
      </nav>
      <main className="landing-main">
        <div className="eyebrow">
          <Sprout size={16} /> A LITTLE CLOSER TO YOUR PETLIBRO PETS
        </div>
        <h1>
          Your PETLIBRO camera.
          <br />
          <em>Their little world.</em>
        </h1>
        <p className="landing-copy">
          Niblie is a private home for your PETLIBRO Granary camera, recordings
          and animal profiles. From a cat’s midnight snack to the goats’
          breakfast club, keep their little moments together.
        </p>
        <div className="actions">
          <Button asChild>
            <Link href="/login">
              Sign in <ArrowRight size={17} />
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/demo">Take a look around</Link>
          </Button>
        </div>
        <div className="landing-features">
          <span>
            <Camera />
            Your cameras, your recordings
          </span>
          <span>
            <Heart />
            Every animal belongs
          </span>
          <span>
            <ShieldCheck />
            Private by design · self-hosted
          </span>
        </div>
        <div className="landing-preview">
          <div className="preview-note">
            <span className="tiny-label">LIFE, A LITTLE CLOSER</span>
            <h2>
              Small creatures.
              <br />
              Big personalities.
            </h2>
            <p>
              Know who stopped by,
              <br />
              and catch what you missed.
            </p>
          </div>
          <div
            className="animal-scene illustrated-hero"
            role="img"
            aria-label="Niblie: a cheerful cat and goat at home together"
          />
        </div>
        <section className="compatibility" aria-labelledby="petlibro-support">
          <div>
            <span className="tiny-label">MADE TO CONNECT WITH PETLIBRO</span>
            <h2 id="petlibro-support">
              A familiar feeder. A new window into their day.
            </h2>
            <p>
              Local camera access with the original firmware. Your feeding
              schedules stay in place.
            </p>
          </div>
          <div className="support-pills">
            <span>
              <Camera size={17} /> Granary camera · 1080p bridge verified
            </span>
            <span className="planned">
              <Droplets size={17} /> Fountain readings · optional
            </span>
          </div>
          <div className="product-gallery">
            <figure>
              <Image
                src="/devices/petlibro-granary-camera.png"
                alt="PETLIBRO Granary camera feeder with two bowls, manufacturer product photo"
                width={800}
                height={800}
              />
              <figcaption>
                <strong>Granary Smart Camera Feeder</strong>
                <span>Local 1080p camera bridge verified</span>
              </figcaption>
            </figure>
            <figure>
              <Image
                src="/devices/petlibro-dockstream-2-black.png"
                alt="PETLIBRO Black PETLIBRO Dockstream 2 plug-in smart fountain, manufacturer product photo"
                width={800}
                height={854}
              />
              <figcaption>
                <strong>Dockstream 2 Smart Fountain</strong>
                <span>Device registration and optional water readings</span>
              </figcaption>
            </figure>
          </div>
          <p className="support-note">
            Verified on one PLAF203-family camera feeder. Other models and
            firmware need testing. Niblie is an independent project and is not
            affiliated with PETLIBRO. Product photos © PETLIBRO.{" "}
            <a href="https://petlibro.com/products/granary-camera-monitoring-feeder-double-food-tray">
              Feeder photo source
            </a>{" "}
            ·{" "}
            <a href="https://petlibro.com/products/dockstream-2-smart-fountain">
              Fountain photo source
            </a>
            .
          </p>
        </section>
        <section
          className="landing-capabilities"
          aria-labelledby="features-title"
        >
          <span className="tiny-label">THE LITTLE THINGS, ALL TOGETHER</span>
          <h2 id="features-title">More than a peek at the food bowl.</h2>
          <div className="capability-grid">
            <article>
              <Camera />
              <h3>Watch live</h3>
              <p>
                Open your connected camera through your private household. Live
                1080p playback is verified in the web app.
              </p>
              <small>Local bridge supported</small>
            </article>
            <article>
              <Film />
              <h3>Keep their moments</h3>
              <p>
                Save video to your own storage, then play or download it.
                Existing videos on the feeder’s SD card need a separate import.
              </p>
              <small>Local recording supported</small>
            </article>
            <article>
              <Heart />
              <h3>Every animal belongs</h3>
              <p>
                Profiles for cats, goats and everyone in between. Keep their
                notes and devices in one household.
              </p>
              <small>Profiles available</small>
            </article>
            <article>
              <Tv />
              <h3>Make room on the TV</h3>
              <p>
                A spacious camera view with arrow-key navigation, alongside a
                React Native app for Android and iOS.
              </p>
              <small>TV view available · mobile in testing</small>
            </article>
            <article>
              <ShieldCheck />
              <h3>A private little home</h3>
              <p>
                Your own server, household permissions, authenticator codes and
                recovery codes protect your animal profiles and video.
              </p>
              <small>Accounts and 2FA available</small>
            </article>
            <article>
              <Sparkles />
              <h3>Learn who stopped by</h3>
              <p>
                Review identity suggestions from your pet photos and recorded
                moments. A visit to a bowl cannot tell us how much was eaten.
              </p>
              <small>Pet recognition in testing</small>
            </article>
          </div>
        </section>
      </main>
      <footer className="landing-footer">
        Self-hosted local video storage. No PETLIBRO subscription is needed for
        the verified local camera connection. Manufacturer cloud services remain
        separate.
        <Link href="/demo">
          See an example household <ArrowRight size={15} />
        </Link>
      </footer>
    </div>
  );
}
