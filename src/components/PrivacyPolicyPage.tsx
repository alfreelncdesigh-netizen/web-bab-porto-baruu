export default function PrivacyPolicyPage() {
  return (
    <section
      aria-labelledby="privacy-policy-heading"
      className="min-h-screen py-10 sm:py-14 md:py-16 bg-transparent"
    >
      <div className="w-full max-w-3xl mx-auto px-6 sm:px-8">
        {/* Document Header */}
        <header className="pb-8 border-b border-zinc-200/80 dark:border-zinc-800/80 space-y-2.5">
          <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#1E3A8A] dark:text-blue-400">
            Albianfreelnc Creative Hub
          </p>
          <h1
            id="privacy-policy-heading"
            className="text-3xl sm:text-4xl font-bold tracking-tight text-zinc-950 dark:text-white leading-tight"
          >
            PRIVACY POLICY
          </h1>
          <p className="text-xs font-mono text-zinc-500 dark:text-zinc-400 pt-1">
            Last Updated: December 12, 2026
          </p>
        </header>

        {/* Policy Sections */}
        <div className="divide-y divide-zinc-200/70 dark:divide-zinc-800/70 text-sm text-zinc-700 dark:text-zinc-300 leading-[1.75]">
          {/* 1. Introduction */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              1. Introduction
            </h2>
            <p>Welcome to Albianfreelnc Creative Hub.</p>
            <p>
              Albianfreelnc respects your privacy and is committed to protecting information
              processed through our website.
            </p>
            <p>
              This Privacy Policy explains how information may be collected, used, stored, and
              protected when visitors access our website and its integrated creative discovery
              services.
            </p>
          </article>

          {/* 2. Information We Collect */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              2. Information We Collect
            </h2>
            <p>Depending on how visitors use the website, we may process:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-700 dark:text-zinc-300">
              <li>Information voluntarily submitted through contact or order forms.</li>
              <li>Technical information necessary for website functionality.</li>
              <li>Search queries and preferences used by creative discovery features.</li>
              <li>
                Authorization information if and when users connect supported third-party services.
              </li>
            </ul>
            <p>We only process information necessary to provide and maintain website functionality.</p>
          </article>

          {/* 3. Pinterest Integration */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              3. Pinterest Integration
            </h2>
            <p>
              Albianfreelnc Creative Hub integrates Pinterest discovery workflows through official
              outbound search links and curated design categories on Pinterest.
            </p>
            <p>
              Where official Pinterest API v5 Trial Access and authorization tokens are enabled on
              the server, the application accesses only the discovery data permitted by the granted
              authorization scope.
            </p>
            <p>This information is used solely to support:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-700 dark:text-zinc-300">
              <li>Pinterest content discovery.</li>
              <li>Inspiration browsing.</li>
              <li>Search-related functionality.</li>
              <li>Displaying permitted Pinterest content and metadata.</li>
            </ul>
            <p>
              We respect Pinterest&apos;s API terms, developer policies, and content ownership
              requirements.
            </p>
            <p>
              Users who grant application authorization can revoke it at any time through their
              Pinterest account settings.
            </p>
          </article>

          {/* 4. Google Fonts Integration */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              4. Google Fonts Integration
            </h2>
            <p>
              Albianfreelnc Creative Hub uses Google Fonts metadata and stylesheets to display,
              preview, and download typography.
            </p>
            <p>
              When Google Fonts resources are loaded, the user&apos;s browser communicates directly
              with Google&apos;s servers to retrieve font stylesheets and font files.
            </p>
            <p>
              Google may process technical information, such as IP addresses and browser-related
              request information, according to its own privacy policies.
            </p>
            <p>Google Fonts is used to provide:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-700 dark:text-zinc-300">
              <li>Font browsing.</li>
              <li>Typography previews.</li>
              <li>Custom text previews.</li>
              <li>Font family and weight selection.</li>
            </ul>
            <p>
              For additional information, please visit:{' '}
              <a
                href="https://developers.google.com/fonts/faq/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#1E3A8A] dark:text-blue-400 hover:underline break-all"
              >
                https://developers.google.com/fonts/faq/privacy
              </a>
            </p>
          </article>

          {/* 5. Pantone Integration */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              5. Pantone Integration
            </h2>
            <p>
              Albianfreelnc Creative Hub provides access to Pantone-related color references, color
              families, and Color of the Year information.
            </p>
            <p>
              Color information is presented through a digital reference catalog, screen-based
              HEX/RGB/CMYK conversion tools, and outbound links to official Pantone listings. Official
              licensed Pantone Connect data requires an active licensed API integration.
            </p>
            <p>
              Pantone names, trademarks, color systems, and related materials remain the property of
              their respective owners.
            </p>
            <p>
              Digital color approximations, including HEX, RGB, and CMYK representations, are
              digital screen conversions and may not exactly match physical Pantone color standards.
            </p>
            <p>
              For more information, users should consult Pantone&apos;s official website:{' '}
              <a
                href="https://www.pantone.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#1E3A8A] dark:text-blue-400 hover:underline break-all"
              >
                https://www.pantone.com/
              </a>
            </p>
          </article>

          {/* 6. Cosmos Integration */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              6. Cosmos Integration
            </h2>
            <p>
              Albianfreelnc Creative Hub provides Cosmos-inspired color exploration and visual
              poster references via a local color-indexed reference catalog paired with external
              search links to Cosmos.so.
            </p>
            <p>These features include:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-700 dark:text-zinc-300">
              <li>Visual inspiration discovery.</li>
              <li>Color-based exploration.</li>
              <li>Similar visual references.</li>
              <li>External links to Cosmos.so search and original content.</li>
            </ul>
            <p>
              Albianfreelnc does not require Cosmos account authentication and does not claim
              ownership of third-party images or creative materials.
            </p>
            <p>
              Content accessed on external pages remains subject to the applicable rights and
              policies of its original owners.
            </p>
            <p>
              For more information, users can visit:{' '}
              <a
                href="https://www.cosmos.so/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#1E3A8A] dark:text-blue-400 hover:underline break-all"
              >
                https://www.cosmos.so/
              </a>
            </p>
          </article>

          {/* 7. Third-Party Services */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              7. Third-Party Services
            </h2>
            <p>Our website may connect to external platforms and services.</p>
            <p>
              Each third-party service operates under its own privacy policy, terms of use, and
              data-handling practices.
            </p>
            <p>Albianfreelnc does not control the privacy practices of external services.</p>
            <p>Users are encouraged to review the relevant policies before using third-party features.</p>
          </article>

          {/* 8. Data Usage */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              8. Data Usage
            </h2>
            <p>Information processed through our website may be used to:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-zinc-700 dark:text-zinc-300">
              <li>Operate and maintain website functionality.</li>
              <li>Provide creative discovery features.</li>
              <li>Improve search and browsing experiences.</li>
              <li>Maintain website security.</li>
              <li>Respond to user requests.</li>
            </ul>
            <p>We do not sell users&apos; personal information.</p>
          </article>

          {/* 9. Data Storage and Security */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              9. Data Storage and Security
            </h2>
            <p>We take reasonable measures to protect information processed through our website.</p>
            <p>
              Where API credentials or authorization tokens are used, they are handled server-side
              and are not exposed in publicly accessible frontend code.
            </p>
            <p>
              Information is retained only as necessary for the purposes described in this policy and
              applicable requirements.
            </p>
          </article>

          {/* 10. Data Deletion and Revoking Access */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              10. Data Deletion and Revoking Access
            </h2>
            <p>
              Users may revoke third-party application access through the relevant platform&apos;s
              account settings.
            </p>
            <p>
              For requests concerning information processed directly by Albianfreelnc, users may
              contact us using the information below.
            </p>
            <p>
              Requests will be reviewed according to applicable requirements and actual data
              retention practices.
            </p>
          </article>

          {/* 11. Children's Privacy */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              11. Children&apos;s Privacy
            </h2>
            <p>
              Albianfreelnc Creative Hub is not intended to knowingly collect personal information
              from children without appropriate authorization where required by applicable law.
            </p>
          </article>

          {/* 12. Changes to This Privacy Policy */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              12. Changes to This Privacy Policy
            </h2>
            <p>
              We may update this Privacy Policy when our services, integrations, or data practices
              change.
            </p>
            <p>Updated versions will be published on this page with a revised update date.</p>
          </article>

          {/* 13. Contact Information */}
          <article className="py-7 space-y-3">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
              13. Contact Information
            </h2>
            <p>For questions, concerns, or privacy-related requests, please contact:</p>
            <div className="pt-1 space-y-1 text-zinc-800 dark:text-zinc-200">
              <p className="font-semibold text-zinc-950 dark:text-white">Albianfreelnc</p>
              <p>
                Website:{' '}
                <a
                  href="https://alfreelncdesign.vercel.app"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1E3A8A] dark:text-blue-400 hover:underline break-all"
                >
                  https://alfreelncdesign.vercel.app
                </a>
              </p>
              <p>
                Email:{' '}
                <a
                  href="mailto:alfreelnc.desigh@gmail.com"
                  className="text-[#1E3A8A] dark:text-blue-400 hover:underline break-all"
                >
                  alfreelnc.desigh@gmail.com
                </a>
              </p>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
