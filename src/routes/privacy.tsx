import { createFileRoute, Link } from "@tanstack/react-router";

import { CONTACT_EMAIL } from "@/lib/site-contact";

const TITLE = "Privacyverklaring — valvora";
const DESCRIPTION = "Wat valvora (website en telefoon-app) wel en niet over je bewaart, wie het ontvangt en hoe je je account verwijdert.";
const UPDATED = "18 december 2026";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "article" },
      { property: "og:url", content: "https://valvora.nl/privacy" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
  }),
  component: PrivacyPage,
});

type Block = { h: string; id?: string; p?: string[]; ul?: string[] };

const NL: Block[] = [
  {
    h: "In het kort",
    ul: [
      "Berichten, foto's, documenten en gedeelde locaties worden op je eigen apparaat versleuteld. De server bewaart alleen de versleutelde vorm en kan de inhoud niet lezen.",
      "Je hebt geen e-mailadres en geen telefoonnummer nodig. Je komt binnen via een uitnodiging van iemand die al lid is.",
      "Meldingen bevatten nooit een afzender of inhoud.",
      "Er zijn geen advertenties en we verkopen of delen geen gegevens voor reclame.",
      "Wie met wie schrijft en wanneer, is voor de beheerder van de server wel zichtbaar. Dat staat hieronder precies beschreven.",
    ],
  },
  {
    h: "Wie is verantwoordelijk",
    p: [
      `valvora (valvora.nl en de telefoon-app Valvora) wordt beheerd door de eigenaar van valvora.nl. Voor vragen, een verzoek om inzage, correctie of verwijdering: ${CONTACT_EMAIL}.`,
      "valvora is open source. Wie de code zelf draait op een eigen server, is zelf verantwoordelijk voor die omgeving; deze verklaring gaat over valvora.nl en de app die daarmee praat.",
    ],
  },
  {
    h: "Wat we niet kunnen lezen",
    p: [
      "De inhoud van berichten, foto's, documenten en locaties, de naam en het type van een verstuurd bestand, en of een bericht is doorgestuurd. Dat alles zit in de versleutelde inhoud. Je privésleutel staat alleen op je apparaat: in de browser (website) of in de beveiligde opslag van je telefoon (app). Wij hebben hem niet en kunnen hem niet terugzetten.",
    ],
  },
  {
    h: "Wat we wel bewaren",
    ul: [
      "Profiel: de naam die je kiest, je gebruikersnaam en profielfoto als je die instelt, je publieke sleutel en de vingerafdruk daarvan. Je profielfoto is alleen zichtbaar voor jou, je contacten en mensen met wie je in een gesprek zit.",
      "Je contacten, en welke contacten je hebt geverifieerd.",
      "Gesprekken: wie lid is van welk gesprek, de naam van een groep, tijdstippen van berichten, het soort bericht (tekst, foto, bestand of locatie) en de grootte van de versleutelde inhoud.",
      "Afleverstatus: of en wanneer een bericht bij een ontvanger is afgeleverd en gelezen. Leesbevestigingen kun je uitzetten in je profiel.",
      "Je uitnodigingslink.",
      "Herstelcode, als je die instelt: een kopie van je sleutel en aanmelding, versleuteld met jouw code. Zonder de code gaat die kopie niet open; de code zelf krijgen wij nooit.",
      "Meldingen op de website: het adres dat je browser aanmaakt om meldingen te ontvangen. De melding loopt via de meldingsdienst van je browser (bijvoorbeeld Google, Mozilla of Apple) en bevat alleen de tekst \"Nieuw bericht\" of \"Nieuw bericht in\" met de groepsnaam.",
      "Telefoon koppelen: een versleutelde overdracht van je sleutel naar je telefoon, maximaal vijf minuten en één keer op te halen.",
      "Blokkeren en melden (telefoon-app): wie je hebt geblokkeerd, en bij een melding wie je meldt, in welk gesprek, de reden en wat je er zelf bij schrijft. Nooit de inhoud van berichten.",
    ],
  },
  {
    h: "Wat op je eigen apparaat staat",
    ul: [
      "Website: je privésleutel (IndexedDB) en je aanmelding en de laatst gelezen berichten (opslag van de browser). Er worden hiervoor geen cookies gebruikt.",
      "Telefoon-app: je privésleutel en aanmelding in de Keychain (iOS) of Keystore (Android), en je instellingen en laatst gelezen berichten in de opslag van de app.",
      "De app vraagt toegang tot de camera (foto maken, code scannen), je foto's (er één kiezen), je locatie (alleen op het moment dat je hem zelf deelt, nooit op de achtergrond) en meldingen. Je adresboek wordt niet gelezen.",
    ],
  },
  {
    h: "Statistieken van de website",
    p: [
      "valvora.nl gebruikt de bezoekersstatistieken van Lovable, het platform waarop de website draait. Die gebruiken geen cookies, slaan niets op je apparaat op, bewaren geen IP-adressen en herkennen je niet als persoon of als terugkerende bezoeker.",
      "Vastgelegd wordt: welke pagina's worden bezocht (het adres van de pagina, dus ook het nummer van een gesprek dat je opent), waar bezoekers vandaan komen, land, browser, besturingssysteem en soort apparaat, hoe lang een bezoek duurt, hoe snel pagina's laden, fouten, en op welke knoppen en links wordt geklikt. Gedetailleerde gegevens worden 90 dagen bewaard, dagelijkse samenvattingen een jaar.",
      "We leggen klikken en andere handelingen vast voor elke bezoeker, tenzij je browser een Global Privacy Control-signaal stuurt. Basisstatistieken tellen we voor elke bezoeker: bezochte pagina's, tijd op de pagina, laadsnelheid en fouten. Dat gebeurt zonder cookies en zonder je te herkennen.",
    ],
  },
  {
    h: "Cookies",
    p: [
      "Onze hostingpartij plaatst één strikt noodzakelijke cookie. Die zorgt ervoor dat elke pagina die je laadt van dezelfde versie van de website komt. De cookie bevat geen informatie over jou en verloopt binnen 7 dagen.",
    ],
  },
  {
    h: "De telefoon-app",
    p: [
      "De app bevat geen advertenties, geen volgsoftware en geen statistiekenpakket. Bij elk verzoek aan de server stuurt de app zijn versienummer en het platform (iOS of Android) mee; dat wordt geteld om te weten welke versies nog in gebruik zijn. Er wordt geen apparaat-id of reclame-id gelezen.",
    ],
  },
  {
    h: "Wie ontvangt gegevens",
    ul: [
      "Lovable: hosting van de website, de database en de bestandsopslag, en de bezoekersstatistieken. Lovable verzamelt deze gegevens voor ons; het privacybeleid van Lovable (lovable.dev/privacy) legt uit hoe het daarmee omgaat.",
      "De meldingsdienst van je browser, alleen als je meldingen op de website aanzet, en alleen de inhoudsloze melding.",
      "Verder niemand. We verkopen geen gegevens en delen niets voor reclame. Aan een rechtmatig bevel kunnen we alleen voldoen met wat we hebben: de gegevens hierboven, niet de inhoud van berichten.",
    ],
  },
  {
    h: "Hoe lang we bewaren",
    p: [
      "Je gegevens blijven staan zolang je account bestaat. Een bericht dat je verwijdert, wordt bij alle ontvangers van de server gewist, samen met het bijbehorende bestand. Een overdracht naar je telefoon wordt binnen een uur opgeruimd. Meldingen over personen bewaren we zolang dat nodig is om ze af te handelen.",
    ],
  },
  {
    h: "Je account en gegevens verwijderen",
    id: "account-verwijderen",
    p: [
      "In de telefoon-app: open Profiel, ga naar onderen en kies Account verwijderen. Na twee bevestigingen worden je profiel, sleutel, contacten, verificaties, herstelcode, uitnodigingslink en alle berichten en bestanden die je hebt verstuurd of ontvangen direct van de server gewist. Gesprekken tussen jou en één ander verdwijnen helemaal; in groepen verdwijnen jouw berichten en je lidmaatschap. Dit kan niet ongedaan worden.",
      `Gebruik je alleen de website, of kun je niet meer bij je account? Mail ${CONTACT_EMAIL} met je gebruikersnaam en de naam in je profiel. Omdat er geen e-mailadres aan een account hangt, verwijderen we het nadat we hebben kunnen vaststellen dat het van jou is.`,
      "Bezoekersstatistieken zijn niet aan een account gekoppeld en verlopen vanzelf na de termijnen hierboven.",
    ],
  },
  {
    h: "Je rechten",
    p: [
      `Je kunt ons vragen welke gegevens we van je hebben, ze laten corrigeren of laten verwijderen, via ${CONTACT_EMAIL}. Je kunt ook een klacht indienen bij de Autoriteit Persoonsgegevens.`,
    ],
  },
];

const EN: Block[] = [
  {
    h: "Summary",
    ul: [
      "Messages, photos, documents and shared locations are encrypted on your own device. The server stores only the encrypted form and cannot read the content.",
      "No e-mail address or phone number is needed. You join through an invite from an existing member.",
      "Notifications never contain a sender or message content.",
      "There are no ads, and we do not sell or share data for advertising.",
      "Who talks to whom, and when, is visible to the operator of the server. The details are below.",
    ],
  },
  {
    h: "Who is responsible",
    p: [`valvora (valvora.nl and the Valvora phone app) is run by the owner of valvora.nl. Questions and requests for access, correction or deletion: ${CONTACT_EMAIL}.`],
  },
  {
    h: "What we store",
    ul: [
      "Profile: the name you choose, an optional username and profile photo, your public key and its fingerprint.",
      "Your contacts and which of them you verified.",
      "Conversations: membership, group names, message timestamps, message kind (text, photo, file or location) and the size of the encrypted content.",
      "Delivery status: whether and when a message was delivered and read. Read receipts can be turned off.",
      "Your invite link, and, if you set one up, a recovery copy of your key encrypted with a code only you have.",
      "Website notifications: the address your browser creates for push messages. The push goes through your browser's push service and only says \"New message\" (in Dutch), optionally with a group name.",
      "Blocking and reporting (phone app): who you blocked, and for a report: who you report, in which conversation, the reason and your own note. Never message content.",
    ],
  },
  {
    h: "What we cannot read",
    p: ["Message content, photos, documents, locations, file names and whether a message was forwarded. Your private key exists only on your device."],
  },
  {
    h: "Phone app",
    p: [
      "The app has no ads, no tracking and no analytics package. It reads no device or advertising identifier and never reads your address book. With every request it sends its version number and platform, which are counted to know which versions are in use. Permissions: camera (take a photo, scan a code), photos (pick one), location (only at the moment you share it, never in the background) and notifications.",
    ],
  },
  {
    h: "Website statistics and cookies",
    p: [
      "valvora.nl uses the visitor analytics of Lovable, the platform that hosts the site. It uses no cookies, stores nothing on your device, does not keep IP addresses and does not identify visitors. It records pages visited (the page address, which includes the number of a conversation you open), where visitors came from, country, browser, operating system and device type, how long they stay, how fast pages load, errors, and clicks on buttons and links. Detailed data is kept for 90 days and daily summaries for a year. Lovable collects this data for us; Lovable's privacy policy (lovable.dev/privacy) explains how it handles it.",
      "We record clicks and other actions for every visitor, unless your browser sends a Global Privacy Control signal. We count basic visit statistics for every visitor: pages visited, time on page, page speed and errors. This uses no cookies and doesn't identify you.",
      "Our hosting provider sets one strictly necessary cookie. It makes sure every page you load comes from the same version of the site. It holds no information about you and expires within 7 days.",
    ],
  },
  {
    h: "Deleting your account and data",
    p: [
      "In the phone app: open Profiel, scroll down and choose Account verwijderen. After two confirmations your profile, key, contacts, verifications, recovery copy, invite link and every message and file you sent or received are erased from the server at once. One-to-one conversations disappear entirely; in groups your messages and membership are removed. This cannot be undone.",
      `If you only use the website, or can no longer reach your account, e-mail ${CONTACT_EMAIL} with your username and profile name. Because no e-mail address is tied to an account, we delete it once we have established that it is yours.`,
    ],
  },
  {
    h: "Your rights",
    p: [`You can ask what data we hold about you and have it corrected or deleted via ${CONTACT_EMAIL}. You can also lodge a complaint with the Dutch data protection authority (Autoriteit Persoonsgegevens).`],
  },
];

function Section({ blocks }: { blocks: Block[] }) {
  return (
    <div className="space-y-8">
      {blocks.map((b) => (
        <section key={b.h} id={b.id} className="scroll-mt-6 space-y-3">
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{b.h}</h2>
          {b.p?.map((t) => (
            <p key={t} className="text-[15px] leading-relaxed text-muted-foreground">
              {t}
            </p>
          ))}
          {b.ul ? (
            <ul className="list-disc space-y-2 pl-5 text-[15px] leading-relaxed text-muted-foreground">
              {b.ul.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </div>
  );
}

function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-background px-4 py-10">
      <main className="mx-auto w-full max-w-2xl">
        <header className="mb-10">
          <Link to="/" className="inline-flex items-center gap-3">
            <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 rounded-xl shadow-sm" />
            <span className="text-lg font-semibold tracking-tight">valvora</span>
          </Link>
          <h1 className="mt-8 text-3xl font-semibold tracking-tight">Privacyverklaring</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Voor valvora.nl en de telefoon-app Valvora. Laatst bijgewerkt op {UPDATED}.{" "}
            <a href="#english" className="underline underline-offset-4">
              English version below
            </a>
            .
          </p>
        </header>

        <Section blocks={NL} />

        <div id="english" className="mt-16 scroll-mt-6 border-t pt-10">
          <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
          <p className="mt-2 mb-10 text-sm text-muted-foreground">
            For valvora.nl and the Valvora phone app. Last updated 18 December 2026. The Dutch text above is the full version.
          </p>
          <Section blocks={EN} />
        </div>

        <footer className="mt-16 border-t pt-6 text-sm text-muted-foreground">
          <Link to="/terms" className="underline underline-offset-4">
            Gebruiksregels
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
