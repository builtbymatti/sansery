/**
 * The imprint and the privacy page of sansery.com, in English and German.
 * Who runs the site stands in site/operator.json. Git ignores that file, so no address ends up
 * in the repository, and nobody publishes a copy of the site under someone else's name.
 */
import { existsSync, readFileSync } from 'node:fs'
const file = 'site/operator.json'
export const operator = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
export const footer = operator ? '<a href="./imprint/">Imprint</a><a href="./privacy/">Privacy</a>' : ''

const link = (url, text = url.replace(/^https:\/\/(www\.)?|\/$/g, '')) => `<a href="${url}">${text}</a>`
/** Keeps references such as "Art. 28 DSGVO" and the word E-Mail on one line. */
const whole = (line) =>
  line
    .replace(/(Art\.|Abs\.|lit\.|Nr\.|no\.|§) /g, '$1&nbsp;')
    .replace(/(\d) (?=\(\d|Abs|lit|Nr|no\.)/g, '$1&nbsp;')
    .replace(/(\)) (?=\([a-z]\)|no\.)/g, '$1&nbsp;')
    .replace(/ (GDPR|DSGVO|TDDDG|MStV|DDG)\b/g, '&nbsp;$1')
    .replace(/E-Mail(?![^<]*>)/g, '<span class="whole">E-Mail</span>')
const p = (...lines) => lines.map((line) => `<p>${whole(line)}</p>`).join('')

/** Whoever serves the files, and the terms under which they handle the data of visitors. */
const hosts = {
  vercel: {
    name: 'Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, USA',
    short: 'Vercel',
    notice: 'https://vercel.com/legal/privacy-notice',
    terms: 'https://vercel.com/legal/dpa',
  },
  cloudflare: {
    name: 'Cloudflare, Inc., 101 Townsend St, San Francisco, CA 94107, USA',
    short: 'Cloudflare',
    notice: 'https://www.cloudflare.com/privacypolicy/',
    terms: 'https://www.cloudflare.com/cloudflare-customer-dpa/',
  },
}

const contact = (o, phone, mail) =>
  p(
    `${phone}: <a href="tel:${o.phone.replace(/[^+\d]/g, '')}">${o.phone}</a><br>${mail}: <a href="mailto:${o.email}">${o.email}</a>`,
  )
const address = (o, country) => `${o.name}<br>${o.street}<br>${o.city}<br>${country}`

/** Every part as [English, German], each with a title and its text. Both stand in one row. */
const imprint = (o) => [
  [
    ['Provider', p('Information under § 5 DDG (German Digital Services Act)', address(o, 'Germany'))],
    ['Impressum', p('Angaben gemäß § 5 DDG (Digitale-Dienste-Gesetz)', address(o, 'Deutschland'))],
  ],
  [
    ['Contact', contact(o, 'Phone', 'Email')],
    ['Kontakt', contact(o, 'Telefon', 'E-Mail')],
  ],
  o.taxId && [
    ['Business identification number', p(o.taxId)],
    ['Wirtschafts-Identifikationsnummer', p(o.taxId)],
  ],
  [
    ['Responsible for the content', p(`${o.name}, address as above (§ 18 (2) MStV)`)],
    ['Verantwortlich für den Inhalt', p(`${o.name}, Anschrift wie oben (§ 18 Abs. 2 MStV)`)],
  ],
  [
    [
      'Names and logos',
      p(
        'Claude Code, Codex, Grok Build, Antigravity, GitHub Copilot, opencode and their logos belong to their owners. They are shown here only to say which agents work with Sansery. Sansery is an independent project and has no connection to these companies.',
      ),
    ],
    [
      'Namen und Logos',
      p(
        'Claude Code, Codex, Grok Build, Antigravity, GitHub Copilot, opencode und ihre Logos gehören ihren Inhabern. Sie zeigen hier nur, mit welchen Agenten Sansery funktioniert. Sansery ist ein unabhängiges Projekt und steht in keiner Verbindung zu diesen Unternehmen.',
      ),
    ],
  ],
]

const privacy = (o) => {
  const host = hosts[o.host]
  if (!host) throw Error(`Unknown host "${o.host}" in ${file}. Known: ${Object.keys(hosts).join(', ')}`)
  const mail = `<a href="mailto:${o.email}">${o.email}</a>`,
    office = link('https://www.datenschutz-mv.de/')
  return [
    [
      [
        'In short',
        p(
          'This site works without cookies, analytics, advertising or accounts. Everything it loads comes from its own server. What you draw stays in your browser.',
        ),
      ],
      [
        'Kurz gesagt',
        p(
          'Diese Website kommt ohne Cookies, Analyse, Werbung und Benutzerkonten aus. Alles, was sie lädt, kommt vom eigenen Server. Was Sie zeichnen, bleibt in Ihrem Browser.',
        ),
      ],
    ],
    [
      ['Who is responsible', p(address(o, 'Germany')) + contact(o, 'Phone', 'Email')],
      ['Verantwortlicher', p(address(o, 'Deutschland')) + contact(o, 'Telefon', 'E-Mail')],
    ],
    [
      [
        'When you open a page',
        p(
          'Your browser sends your IP address, the time, the address of the page and of the page you came from, and the type and version of your browser and operating system. The server needs this to deliver the page and to fend off attacks.',
          'The legal basis is Art. 6 (1) (f) GDPR. My legitimate interest is a website that works and is secure. You are not obliged to provide this data, but no page can be delivered without an IP address.',
        ),
      ],
      [
        'Beim Aufruf einer Seite',
        p(
          'Ihr Browser übermittelt Ihre IP-Adresse, die Uhrzeit, die Adresse der aufgerufenen und der zuvor besuchten Seite sowie Art und Version von Browser und Betriebssystem. Der Server braucht diese Daten, um die Seite auszuliefern und Angriffe abzuwehren.',
          'Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Mein berechtigtes Interesse ist eine funktionierende und sichere Website. Sie sind nicht verpflichtet, diese Daten bereitzustellen. Ohne IP-Adresse kann aber keine Seite ausgeliefert werden.',
        ),
      ],
    ],
    [
      [
        'Hosting',
        p(
          `The site is hosted by ${host.name}. ${host.short} processes the data above to deliver the site for me. Its terms refer to this data processing addendum: ${link(host.terms)}`,
          `Data can be transferred to the USA. ${host.short} is certified under the EU-US Data Privacy Framework, for which the European Commission has decided that the level of protection is adequate (Art. 45 GDPR). The addendum also contains the standard contractual clauses of the EU.`,
          `The data is deleted once it is no longer needed to run and protect the site. ${host.short} describes the details in its privacy notice: ${link(host.notice)}`,
        ),
      ],
      [
        'Hosting',
        p(
          `Die Website liegt bei ${host.name}. ${host.short} verarbeitet die genannten Daten, um die Website für mich auszuliefern. Die Nutzungsbedingungen verweisen dafür auf diesen Zusatz zur Datenverarbeitung: ${link(host.terms)}`,
          `Dabei können Daten in die USA übermittelt werden. ${host.short} ist nach dem EU-US Data Privacy Framework zertifiziert, für das ein Angemessenheitsbeschluss der Europäischen Kommission besteht (Art. 45 DSGVO). Der Zusatz enthält außerdem die Standardvertragsklauseln der EU.`,
          `Die Daten werden gelöscht, sobald sie für Betrieb und Schutz der Website nicht mehr nötig sind. Einzelheiten nennt ${host.short} in den eigenen Datenschutzhinweisen: ${link(host.notice)}`,
        ),
      ],
    ],
    [
      [
        'Saved in your browser',
        p(
          'If you swap black and white, your browser remembers it. The editor saves your current design, up to six earlier ones, your own presets and your settings, so you can carry on later. It uses the local storage of your browser for this, and only once you change something.',
          'None of it is sent to me. It stays until you delete the data of this website in your browser. Because you use these functions yourself, no consent is needed (§ 25 (2) no. 2 TDDDG).',
        ),
      ],
      [
        'In Ihrem Browser gespeichert',
        p(
          'Wenn Sie Schwarz und Weiß tauschen, merkt sich Ihr Browser das. Der Editor speichert Ihren aktuellen Entwurf, bis zu sechs frühere, eigene Vorlagen und Ihre Einstellungen, damit Sie später weitermachen können. Dafür nutzt er den lokalen Speicher Ihres Browsers, und zwar erst, wenn Sie etwas ändern.',
          'Nichts davon wird an mich gesendet. Es bleibt gespeichert, bis Sie die Daten dieser Website in Ihrem Browser löschen. Da Sie diese Funktionen selbst nutzen, ist keine Einwilligung nötig (§ 25 Abs. 2 Nr. 2 TDDDG).',
        ),
      ],
    ],
    [
      [
        'Links to designs',
        p(
          'A link to a design holds the whole design in the part after the # sign. Browsers do not send that part to the server. Whoever gets the link can open the design. The links from your agent lead to the editor on this site too. If you open one, the same applies as for any other page.',
        ),
      ],
      [
        'Links zu Entwürfen',
        p(
          'Ein Link zu einem Entwurf enthält den ganzen Entwurf in dem Teil nach dem #-Zeichen. Browser senden diesen Teil nicht an den Server. Wer den Link bekommt, kann den Entwurf öffnen. Auch die Links Ihres Agenten führen zum Editor auf dieser Website. Wenn Sie einen öffnen, gilt dasselbe wie beim Aufruf jeder anderen Seite.',
        ),
      ],
    ],
    [
      [
        'Email and phone',
        p(
          'If you write or call, I use what you tell me to answer you. The legal basis is Art. 6 (1) (b) GDPR if it concerns a contract, otherwise Art. 6 (1) (f) GDPR with my interest in answering you. My mailbox is hosted by Apple (iCloud Mail).',
          'I delete the data once your request is settled, unless the law requires me to keep it.',
        ),
      ],
      [
        'E-Mail und Telefon',
        p(
          'Wenn Sie schreiben oder anrufen, nutze ich Ihre Angaben, um Ihnen zu antworten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, wenn es um einen Vertrag geht, sonst Art. 6 Abs. 1 lit. f DSGVO mit meinem Interesse, Ihnen zu antworten. Mein Postfach liegt bei Apple (iCloud Mail).',
          'Ich lösche die Daten, sobald Ihr Anliegen erledigt ist, sofern mich kein Gesetz zur Aufbewahrung verpflichtet.',
        ),
      ],
    ],
    [
      [
        'GitHub and npm',
        p(
          'The site links to GitHub and npm. They receive data only once you open such a link or run the npx command, which downloads Sansery from npm. After that it runs on your own computer and sends me nothing on its own.',
        ),
      ],
      [
        'GitHub und npm',
        p(
          'Die Website verlinkt auf GitHub und npm. Diese Dienste erhalten erst dann Daten, wenn Sie einen solchen Link öffnen oder den npx-Befehl ausführen, der Sansery von npm lädt. Danach läuft Sansery auf Ihrem eigenen Computer und sendet mir von sich aus nichts.',
        ),
      ],
    ],
    [
      [
        'Your rights',
        p(
          `You can ask what data I hold about you, have it corrected, deleted or restricted, and receive it in a common format (Art. 15 to 18 and 20 GDPR). Write to ${mail}.`,
          `You can also complain to a data protection authority. The one in charge of me is the Landesbeauftragter für Datenschutz und Informationsfreiheit Mecklenburg-Vorpommern: ${office}`,
          'There is no automated decision-making and no profiling.',
        ),
      ],
      [
        'Ihre Rechte',
        p(
          `Sie können Auskunft über Ihre Daten verlangen, sie berichtigen, löschen oder einschränken lassen und sie in einem gängigen Format erhalten (Art. 15 bis 18 und 20 DSGVO). Schreiben Sie an ${mail}.`,
          `Sie können sich außerdem bei einer Datenschutzaufsicht beschweren. Für mich zuständig ist der Landesbeauftragte für Datenschutz und Informationsfreiheit Mecklenburg-Vorpommern: ${office}`,
          'Es gibt keine automatisierte Entscheidungsfindung und kein Profiling.',
        ),
      ],
    ],
    [
      [
        'Your right to object',
        p(
          '<strong>Where I process data on the basis of Art. 6 (1) (f) GDPR, you can object at any time for reasons that arise from your particular situation (Art. 21 GDPR). An informal email is enough.</strong>',
          'As of December 2026',
        ),
      ],
      [
        'Ihr Widerspruchsrecht',
        p(
          '<strong>Soweit ich Daten auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO verarbeite, können Sie jederzeit aus Gründen widersprechen, die sich aus Ihrer besonderen Situation ergeben (Art. 21 DSGVO). Eine formlose E-Mail genügt.</strong>',
          'Stand: Dezember 2026',
        ),
      ],
    ],
  ]
}

const column = (rows, i, lang) =>
  `<section lang="${lang}" id="${lang}">${rows.map((row) => `<article><h2>${row[i][0]}</h2>${row[i][1]}</article>`).join('')}</section>`
/** The finished pages by folder. They share the styles of the front page and need no script. */
export const pages = (styles, o = operator) =>
  Object.entries({ imprint: ['Imprint', imprint(o)], privacy: ['Privacy', privacy(o)] }).map(
    ([folder, [title, all]]) => {
      const rows = all.filter(Boolean),
        tab = (to, name) =>
          `<a href="../${to}/"${to === folder ? ' aria-current="page"' : ''}>${name}</a>`
      return [
        folder,
        `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="robots" content="noindex" />
    <title>${title} - Sansery</title>
    <link rel="icon" href="../favicon.ico" sizes="32x32" />
    <link rel="icon" href="../icon.svg" type="image/svg+xml" />
    <link rel="stylesheet" href="../${styles}" />
    <script>
      try {
        if (localStorage.getItem('sansery.theme') === 'light')
          document.documentElement.dataset.theme = 'light'
      } catch {}
    </script>
  </head>
  <body class="legal">
    <a class="skip" href="#main">Skip to content</a>
    <div class="rails frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <header class="bar solid">
      <i class="line" aria-hidden="true"></i>
      <div class="frame cells">
        <a class="brand" href="../" aria-label="Sansery, to the front page">
          <svg viewBox="0 0 48 48" fill="currentColor" aria-hidden="true"><path d="M0 0H48V7L12 15V22.5L48 14.5V48H0V41L36 33V25.5L0 33.5Z" /></svg>
          <span>Sansery</span>
        </a>
        <nav aria-label="Legal">${tab('imprint', 'Imprint')}${tab('privacy', 'Privacy')}</nav>
      </div>
    </header>
    <main id="main" class="frame cells" style="--rows: ${rows.length}">
      <div class="head"><h1>${title}</h1><a class="tongue" href="#de" lang="de">Deutsch</a></div>
      ${column(rows, 0, 'en')}
      ${column(rows, 1, 'de')}
    </main>
  </body>
</html>
`,
      ]
    },
  )
