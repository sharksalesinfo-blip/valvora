import { createFileRoute, Link } from "@tanstack/react-router";

import { CONTACT_EMAIL } from "@/lib/site-contact";

const TITLE = "Gebruiksregels — valvora";
const DESCRIPTION = "De regels voor het gebruik van valvora: wat niet mag, hoe je iets meldt of iemand blokkeert, en wat er met meldingen gebeurt.";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "https://valvora.nl/terms" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TermsPage,
});

const NL = {
  rules: [
    "Stuur niets dat strafbaar is. Materiaal van seksueel misbruik van kinderen is altijd verboden.",
    "Geen bedreiging, intimidatie, haat of het aanzetten tot geweld.",
    "Geen spam, oplichting of je voordoen als iemand anders.",
    "Deel geen privégegevens of beelden van anderen zonder hun toestemming.",
  ],
  after: [
    "Melden en blokkeren: houd in de app een bericht vast en kies Melden of Blokkeren, of doe dit bij de gegevens van een contact. Wie je blokkeert, zie je niet meer; die persoon krijgt daar geen bericht van.",
    "Berichten zijn end-to-end versleuteld: de beheerder kan ze niet lezen. Een melding bevat daarom wie je meldt, in welk gesprek, de reden en je eigen toelichting. Meldingen worden binnen 24 uur bekeken.",
    "Wie deze regels overtreedt, kan zijn account kwijtraken. Een verwijderd account en zijn berichten zijn niet terug te halen.",
    "valvora wordt aangeboden zoals het is, zonder garantie op beschikbaarheid. Je sleutel staat alleen op je eigen apparaat: raak je die kwijt zonder werkende herstelcode, dan is je account niet te herstellen.",
  ],
};
const EN = {
  rules: [
    "Do not send anything illegal. Child sexual abuse material is always forbidden.",
    "No threats, harassment, hate or incitement to violence.",
    "No spam, scams or impersonation.",
    "Do not share other people's private information or images without their consent.",
  ],
  after: [
    "Report and block: in the app, hold a message and choose Melden (report) or Blokkeren (block), or do so from a contact's details. You no longer see someone you block; they are not told.",
    "Messages are end-to-end encrypted: the operator cannot read them. A report therefore contains who you report, in which conversation, the reason and your own note. Reports are reviewed within 24 hours.",
    "Accounts that break these rules can be removed. A removed account and its messages cannot be restored.",
    "valvora is provided as is, without a guarantee of availability. Your key exists only on your own device: without it and a working recovery code, your account cannot be recovered.",
  ],
};

function Part({ title, intro, t }: { title: string; intro: string; t: typeof NL }) {
  return (
    <section className="space-y-4">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-[15px] leading-relaxed text-muted-foreground">{intro}</p>
      <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-foreground">
        {t.rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      {t.after.map((p) => (
        <p key={p} className="text-[15px] leading-relaxed text-muted-foreground">
          {p}
        </p>
      ))}
    </section>
  );
}

function TermsPage() {
  return (
    <div className="min-h-dvh bg-background px-4 py-10">
      <main className="mx-auto w-full max-w-2xl">
        <Link to="/" className="mb-8 inline-flex items-center gap-3">
          <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl shadow-sm" />
          <span className="text-lg font-semibold tracking-tight">valvora</span>
        </Link>
        <Part title="Gebruiksregels" intro="Voor valvora.nl en de telefoon-app Valvora. Door valvora te gebruiken ga je akkoord met deze regels." t={NL} />
        <div className="mt-16 border-t pt-10">
          <Part title="Terms of use" intro="For valvora.nl and the Valvora phone app. By using valvora you agree to these rules." t={EN} />
        </div>
        <footer className="mt-16 border-t pt-6 text-sm text-muted-foreground">
          <Link to="/privacy" className="underline underline-offset-4">
            Privacyverklaring
          </Link>
          {" · "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="underline underline-offset-4">
            {CONTACT_EMAIL}
          </a>
        </footer>
      </main>
    </div>
  );
}
