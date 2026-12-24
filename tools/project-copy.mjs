/**
 * The copy that belongs to each project page, not to its home-page panel.
 *
 * SLUGS maps each panel's own id to its URL slug (URLs, so never derived from
 * a title). PROJECT_META carries the page's complete search description, schema
 * type/category and content-review date; CASE_STUDIES carries its case study
 * (question, contribution, source, method, evidence, limitations). Keeping
 * them here separates the hand-written copy from the generator that renders
 * it; every number in a case study is one the panel already publishes, and
 * the precision figure is attributed to its own evaluation.
 */

/** panel id → slug. URLs, so never derive these from a title. */
export const SLUGS = {
  '13': 'game-hours',
  '01': 'content-tracking-dashboard',
  '04': 'irish-visa-decision-tracker',
  '05': 'cents-expense-tracker',
  '06': 'excel-python-eda',
  '07': 'pink-eye-cnn',
  '08': 'interactive-tableau-dashboards',
  '09': 'rbi-weekly-dashboard',
  '10': 'csnl-module-picker',
  '11': 'terralens-earth',
  '12': 'herbarium-expense-tracker',
};

/**
 * Search/social copy and structured-data facts that are specific to the project
 * page rather than its home-page panel. Descriptions are complete sentences,
 * never a slice through a clause. The dates are the project page's first
 * publication and its last substantive content review; update `modified` when
 * the case study changes, not whenever the generator happens to run.
 */
export const PROJECT_META = {
  'content-tracking-dashboard': {
    description: 'A personal media dashboard built with vanilla JavaScript, Cloudflare Workers and D1, turning 380+ logged titles into KPIs, trends and interactive charts.',
    type: 'SoftwareApplication', category: 'DataVisualizationApplication', operatingSystem: 'Web', modified: '2026-12-24',
  },
  'irish-visa-decision-tracker': {
    description: 'A live public tracker of 69,169 Irish visa decision rows from six offices, with daily summaries, processing trends, Stamp 1G dates and a correction ledger.',
    type: 'SoftwareApplication', category: 'ReferenceApplication', operatingSystem: 'Web', modified: '2026-12-24',
  },
  'cents-expense-tracker': {
    description: 'A privacy-first expense tracker with plain-language entry, local storage, optional Cloudflare KV sync, separate profiles and PIN or biometric protection.',
    type: 'SoftwareApplication', category: 'FinanceApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'excel-python-eda': {
    description: 'Seven real-world datasets cleaned and analysed in Excel and pandas, from bank churn to airline delays, with Tableau charts and every workbook in the repo.',
    type: 'CreativeWork', modified: '2026-12-14',
  },
  'pink-eye-cnn': {
    description: 'A convolutional neural network and Flask camera app that classifies eye images as healthy or infected with conjunctivitis for early, non-diagnostic screening.',
    type: 'SoftwareApplication', category: 'HealthApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'interactive-tableau-dashboards': {
    description: 'Two Tableau Public dashboards for customer analysis and CO2 emissions, using filters, parameters and calculated fields to let viewers explore the data.',
    type: 'CreativeWork', modified: '2026-12-14',
  },
  'rbi-weekly-dashboard': {
    description: 'A scheduled weekly RBI dashboard with 10/26/52-week trends, two-Friday comparisons, policy annotations, an RSS feed and offline access to the latest data.',
    type: 'SoftwareApplication', category: 'FinanceApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'csnl-module-picker': {
    description: 'A live UCD Computer Science module picker that builds clash-free timetables from current university data, with no hardcoded module list or class times.',
    type: 'SoftwareApplication', category: 'EducationalApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'terralens-earth': {
    description: 'TerraLens reads 46 years of NASA MERRA-2 data across 259 tiles and 26 signals, publishing statistical trends with uncertainty, provenance and clear limits.',
    type: 'SoftwareApplication', category: 'DataVisualizationApplication', operatingSystem: 'Web', modified: '2026-12-14',
  },
  'herbarium-expense-tracker': {
    description: 'An Android expense tracker built in Kotlin and Jetpack Compose, with medicine-jar budgets, plain-sentence entry, PIN lock and a ledger kept on the phone.',
    type: 'SoftwareApplication', category: 'FinanceApplication', operatingSystem: 'Android', modified: '2026-12-19',
  },
  'game-hours': {
    description: 'Game Hours is a Windows tray app that tracks play time automatically and shows weekly, monthly and yearly recaps on a private web dashboard.',
    type: 'SoftwareApplication', category: 'UtilitiesApplication', operatingSystem: 'Windows', modified: '2026-12-24',
  },
};

export const PAGE_PUBLISHED = '2026-10-19';

/** Optional app-screen gallery for a project page, keyed by slug. */
export const SCREENSHOTS = {
  'game-hours': {
    layout: 'wide',
    shots: [
      {
        base: 'gamehours-home', width: 720, height: 450,
        alt: 'Game Hours Windows app Home screen showing 2h 35m today, 6h 20m this week, 8 sessions and four tracked games',
        caption: 'Windows app: Home with today, this week and the most-played games.',
      },
      {
        base: 'gamehours-sessions', width: 720, height: 450,
        alt: 'Game Hours Windows app Session ledger showing 113 sessions and 87h 55m, with rows for game, store, start time, time played and edit or delete actions',
        caption: 'Windows app: the session ledger, stored locally.',
      },
      {
        base: 'gamehours-library', width: 720, height: 450,
        alt: 'Game Hours Windows app Games on this PC screen showing eight found games from Steam, Epic, Xbox, GOG and other installs, each with a tracking switch',
        caption: 'Windows app: games found on this PC, with a switch per title.',
      },
      {
        base: 'gamehours-dashboard-light', width: 720, height: 450,
        alt: 'Game Hours web dashboard on a desktop in light theme: 13h 08m 21s played in December 2026, 12 games, a Period at a glance card, and KPI tiles for Play time, Games played and Finished',
        caption: 'Web recap, light: 13h 08m across 12 games in December, with the month at a glance.',
      },
      {
        base: 'gamehours-dashboard-dark', width: 720, height: 450,
        alt: 'Game Hours web dashboard on a desktop in dark theme: 13h 08m 21s played in December 2026, 12 games, a Period at a glance card and KPI tiles for Play time, Games played and Finished',
        caption: 'Web recap, dark: the same month in the dark theme.',
      },
      {
        base: 'gamehours-phone', width: 720, height: 450,
        alt: 'Game Hours web dashboard on a phone in light theme: the This week card shows 1h 51m 21s for Dec 14 to 20, with a bar for each day, above the start of the Total play time card',
        caption: 'Phone: this week at a glance, with a bar for each day.',
      },
      {
        base: 'gamehours-dashboard-library', width: 720, height: 450,
        alt: 'Game Hours web dashboard in light theme showing the Your 12 games poster wall: eleven real game covers with play times, and a letter tile for Euro Truck Simulator 2 Latest',
        caption: 'Games: the poster wall for every title in the period.',
      },
      {
        base: 'gamehours-rhythm', width: 720, height: 450,
        alt: 'Game Hours web dashboard in dark theme showing the Play time rhythm chart for December 2026, with Dec 8 as the busiest day at 2h 25m, beside the Top games list and above the games wall',
        caption: 'Play time rhythm: the busiest day and the top games for the month.',
      },
    ],
  },
  'herbarium-expense-tracker': [
    {
      base: 'herbarium-home',
      alt: 'Herbarium home screen showing Maomao, quick log buttons, a December total of \u20b94,046 and a where-it-went chart',
      caption: 'Home: Maomao, quick log and the month at a glance.',
    },
    {
      base: 'herbarium-scribble',
      alt: 'Herbarium Scribble entry screen showing the sentence \u201clidl groceries 4.47 yesterday\u201d turned into a \u20b94.47 Food expense from a Lidl gift card',
      caption: 'Scribble: one sentence becomes a complete entry.',
    },
    {
      base: 'herbarium-jars',
      alt: 'Herbarium Medicine jars screen showing December budgets for eight drawers, with spending and remaining amounts for Food, Transport, Shopping and other drawers',
      caption: 'Medicine jars: one budget per drawer.',
    },
    {
      base: 'herbarium-ledger',
      alt: 'Herbarium ledger screen showing 30 entries grouped by day, with purchases, amounts, balances and search and filter controls',
      caption: 'The ledger: every entry, grouped by day.',
    },
  ],
};

/**
 * Original depth for every project page (question, contribution, source,
 * method, evidence, limitations) instead of the home summary repeated. Keyed
 * by slug; the build fails if a panel has no metadata or case study.
 */
export const CASE_STUDIES = {
  'game-hours': {
    question: 'Which game is taking your evenings \u2014 and can tracking it stay out of the way?',
    contribution:
      'I built and keep the Rust version of Game Hours: the Windows tray tracker, the local SQLite ledger and dashboard, the library scan, session sync and the private web recap. It is a two-person project; Aarson13 wrote the original Python version and is a co-author.',
    source:
      'Running games on the PC. Game Hours reads Windows uninstall keys, Steam, Epic, GOG, Ubisoft, EA and Xbox library records to find installed games, then watches running processes to time each session; there is no manual start or stop timer.',
    method:
      'Watch running processes every few seconds, start a session when a game appears and end it at the last sighting, then store the session in a local SQLite database. The same ledger renders in the Windows app and, with a private dashboard key, on the web recap; non-games are excluded by one shared rule list.',
    evidence:
      'The Windows release is a 13.0 MB portable executable that runs without Python or a webview, and the live site shows the same session data in a private web recap.',
    limitations:
      'The web recap has no tracking controls: tracking stays in the desktop app, and the live recap needs a private dashboard key. Other platforms share the tracker and dashboard, but Windows is the fully supported target.',
  },
  'content-tracking-dashboard': {
    question: 'What did I watch \u2014 and how has my taste changed year over year?',
    contribution:
      'I built the whole thing end to end: the front end in vanilla HTML, CSS and JavaScript, and the backend as a Cloudflare Worker reading a D1 database \u2014 no framework, no build step.',
    source:
      'My own logged watch history: 380+ titles stored in D1, the same store the dashboard\u2019s watchlist endpoint serves.',
    method:
      'Calculated KPIs and derived metrics over the log, year-over-year comparisons, dynamic filtering and interactive visualisations across eight views - the six dashboard pages plus Random Pick and Submit (Chart.js).',
    evidence:
      'Across 402 logged titles: 3,124 hours watched, 45% of that time on Netflix, and 30% in Drama, the largest genre. The dashboard computes these figures from the same D1 store.',
    limitations:
      'A single person\u2019s log, not a representative sample: the figures describe what was logged, not what was watched, and 380+ titles is a personal history, not a market.',
  },
  'irish-visa-decision-tracker': {
    question: 'What has each Irish visa office decided, and how are decision dates moving?',
    contribution:
      'I built the public tracker and its update pipeline: a scheduled Python scraper on GitHub Actions, a Cloudflare Worker and D1 store, and the searchable front end with daily summaries, trends and a correction ledger.',
    source:
      'Official Irish visa decision reports from New Delhi, Beijing, Abu Dhabi, Abuja, Ankara and Dublin, plus published Stamp 1G and employment-permit processing dates.',
    method:
      'Fetch the flat official reports on a schedule, turn them into structured decision rows, and publish searchable office histories, daily summaries and trend views. Corrections are recorded publicly rather than silently overwriting the record.',
    evidence:
      'The tracker currently publishes 69,169 latest-report rows across six offices (and 79,532 rows in its dated archives), with a live site and a public correction ledger for checking changes.',
    limitations:
      'The tracker reports official publications; it cannot see an individual case, predict a decision, or provide immigration advice. Office reporting gaps and corrections remain part of the source data.',
  },
  'excel-python-eda': {
    question: 'What do seven messy, real-world datasets actually say once they are clean?',
    contribution:
      'I cleaned and analysed all seven datasets in Excel and pandas, documented the transformations, and published the workbooks, notebooks and Tableau charts in the project repository.',
    source:
      'Bank churn, US airline on-time performance, Bangalore BMTC transit, pizza sales, sleep health, Lufthansa and an IBM Coursera fleet inventory dataset.',
    method:
      'Profile missing values, outliers and type mismatches first; clean and transform each source before charting it; then use Excel, pandas and Tableau to compare distributions and surface correlations worth reporting.',
    evidence:
      'Seven completed exploratory analyses, with the underlying workbooks and notebooks available in the GitHub repository rather than only polished chart screenshots.',
    limitations:
      'These are exploratory analyses of separate datasets, not causal studies or a single combined model. Cleaning choices and source coverage shape the patterns reported.',
  },
  'interactive-tableau-dashboards': {
    question: 'What changes when the viewer, rather than a fixed chart, drives the exploration?',
    contribution:
      'I designed and published two Tableau Public dashboards: a customer analysis dashboard and a CO2 emissions view, including their filters, parameters and calculated fields.',
    source:
      'The customer-analysis and CO2-emissions datasets behind the two published Tableau Public workbooks.',
    method:
      'Model the measures and calculated fields, then expose filters and parameters so a viewer can change the comparison and inspect the data instead of reading one static answer.',
    evidence:
      'Both dashboards are publicly available on Tableau Public; the customer analysis dashboard has collected 24 loves from the Tableau community.',
    limitations:
      'The dashboards demonstrate interactive analysis on their published datasets. They are not a production BI deployment, and Tableau Public makes the underlying workbooks public.',
  },
  'pink-eye-cnn': {
    question: 'Can a camera-based screening aid distinguish healthy eyes from conjunctivitis?',
    contribution:
      'I developed the convolutional neural network and integrated it into a Flask application that accepts real-time camera input for an immediate screening result.',
    source:
      'A labelled image dataset containing healthy eyes and eyes infected with conjunctivitis.',
    method:
      'Train a CNN using Conv2D, MaxPooling, ReLU, Dropout and Dense layers, then serve the trained classifier through Flask so a camera image can be screened in the browser.',
    evidence:
      'The GitHub repository contains the model workflow and Flask integration, connecting image classification to a real-time self-screening interface.',
    limitations:
      'This is a learning project, not a medical device or diagnosis. Dataset size and representativeness, lighting and camera quality can affect predictions; symptoms require a qualified clinician.',
  },
  'rbi-weekly-dashboard': {
    question: 'What moved in this week’s Reserve Bank of India data, and by how much?',
    contribution:
      'I built the scheduled ingestion job, the historical store and the public dashboard, including week comparisons, policy annotations, RSS updates and an offline-capable installable build.',
    source:
      'The RBI’s weekly spreadsheets, covering reserves, gold, exchange rates, market indexes, crude-import estimates and FII flows, plus the World Bank’s quarterly external-debt rankings.',
    method:
      'Fetch each Friday report after publication, commit only the values that changed, and compare the new week with the stored series. The dashboard exposes 10/26/52-week trends and a metric-by-metric comparison of any two Fridays.',
    evidence:
      'The live dashboard turns isolated weekly spreadsheets into a searchable history, annotates RBI MPC and Fed decisions on the rupee chart, and retains the latest fetched week offline.',
    limitations:
      'The dashboard depends on the RBI publication schedule and source layout. It republishes and compares official figures; it does not revise them or provide investment advice.',
  },
  'csnl-module-picker': {
    question: 'Which UCD Computer Science modules fit together without a timetable clash?',
    contribution:
      'I built the unofficial module picker and its live data layer, including clash detection, manual module entry and clear states for modules whose target-year timetable is not yet available.',
    source:
      'UCD’s General Reference Timetable and the university’s own CSNL module list, fetched live and refreshed daily by a scheduled function.',
    method:
      'Read current offerings, titles and class times on every load, then assemble a clash-free weekly timetable. Only the target year is served; when UCD has no schedule for that year, the page says so instead of reusing old times.',
    evidence:
      'The live picker updates when UCD adds or retires modules without a code change, and the repository publishes the data-loading and clash-detection implementation.',
    limitations:
      'This is unofficial and depends on UCD’s public pages remaining available and unchanged in structure. Students should confirm their final selection with UCD.',
  },
  'cents-expense-tracker': {
    question: 'Where did my money go this month without my financial data leaving my device?',
    contribution:
      'I built the tracker in vanilla ES modules, including plain-language transaction parsing, separate profiles, local persistence and optional Cloudflare KV and private GitHub backups.',
    source:
      'Expenses entered by the user, such as “lidl groceries 4.47 revolut”; no bank feed or third-party transaction import is required.',
    method:
      'Parse the amount, category and payment method from a plain-language entry, store records locally in localStorage, and make cloud sync an explicit option protected by a PIN or device biometrics.',
    evidence:
      'The live app works with local-only data and offers optional synchronisation across profiles; the implementation has no framework or build-step dependency.',
    limitations:
      'Local-only records can be lost if browser storage is cleared, and optional sync still requires the user to protect their credentials and devices. This is a personal tracker, not accounting software.',
  },
  'terralens-earth': {
    question: 'What is actually changing in a fixed part of the Earth, and does the record support the trend?',
    contribution:
      'I built the explorer and its statistical presentation, keeping provenance, uncertainty and the limits of the evidence beside every mapped result.',
    source:
      'Forty-six complete years of NASA MERRA-2 observations from 1980–2025, sampled across 259 fixed global tiles and 26 environmental signals.',
    method:
      'For each tile, calculate Sen’s slope per decade with a 95% interval and a seasonal Mann–Kendall test with a Hamed–Rao-style correction; adjust p-values with Benjamini–Hochberg within each variable’s 259-tile family.',
    evidence:
      'The result is a map of evidence rather than one global verdict: each tile exposes its trend, uncertainty and provenance, and “not clear” is never presented as proof of no change.',
    limitations:
      'Reanalysis is not a direct sensor network, and a 480-cell grid cannot resolve every local effect. Leaf area is context-only and excluded from the statistical tests.',
  },
  'herbarium-expense-tracker': {
    question: 'Can tracking your spending feel less like homework?',
    contribution:
      'I built the whole Android app in Kotlin and Jetpack Compose: the drawer-and-jar interface, plain-sentence entry, budgets, the herb-point rewards, the PIN and fingerprint lock, backup and export, and the release pipeline that publishes the APK.',
    source:
      'Expenses the user enters by hand, such as \u201clidl groceries 4.47 yesterday\u201d; there is no bank feed, account or cloud service behind it.',
    method:
      'Parse the amount, drawer, account and date out of one written sentence, store every entry on the device, and make each drawer a budget jar that fills and drains so the safe-to-spend figure is visible at a glance. Saving earns herb points that unlock 26 treasures, and a seven-pot garden grows with the logging streak.',
    evidence:
      'The GitHub repository and its stable APK release: a working app of about 2.3 MB, with every jar, chart and flower drawn in code, plus release notes for each build.',
    limitations:
      'This is a personal app for one household, not accounting software: the data lives only on the phone unless a backup is exported, there is no bank reconciliation, and the latest build installs by sideloading the APK rather than from an app store.',
  },
};

