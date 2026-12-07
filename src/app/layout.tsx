import type { Metadata, Viewport } from "next";
import { Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import { ThemeProvider } from "next-themes";
import { HideOnRoutes } from "@/components/hide-on-routes";
import { SiteFooter } from "@/components/site-footer";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SiteHeader } from "@/components/site-header";
import { OnboardingTour } from "@/features/onboarding/onboarding-tour";
import { SettingsProvider } from "@/lib/settings/settings-provider";
import { SETTINGS_BOOT_SCRIPT, THEME_STORAGE_KEY } from "@/lib/settings/model";
import "./globals.css";

// Inter 4 from rsms/inter, self-hosted: Google Fonts' copy drops the
// alternate glyphs we turn on in globals.css. Its optical-size axis gives
// headings the tighter display cut automatically.
const inter = localFont({
  src: "./fonts/InterVariable-latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Soothe Spaces", template: "%s · Soothe Spaces" },
  description: "Find quiet, accessible study spaces on campus.",
  // Link previews (QA-074).
  openGraph: {
    siteName: "Soothe Spaces",
    title: "Soothe Spaces",
    description: "Find quiet, accessible study spaces on campus.",
    type: "website",
    images: [{ url: "/hero-map.webp", width: 1200, height: 900, alt: "The Soothe Spaces campus map" }],
  },
  twitter: { card: "summary_large_image" },
  // Proves site ownership to Google Search Console, which Google requires
  // before it shows "Soothe Spaces" on the sign-in consent screen.
  verification: {
    google: "IEv4Pp3p81YD0Q3URrLYhkrvKUzuTdw5Vh5INrkD530",
  },
  // Installed app (src/app/manifest.ts links itself). iOS reads these
  // instead of the manifest's icons and name.
  icons: { apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Soothe Spaces", statusBarStyle: "default" },
};

// The browser and installed-app title bar: --background in each mode.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: SETTINGS_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider
          attribute="data-theme"
          enableSystem
          defaultTheme="system"
          storageKey={THEME_STORAGE_KEY}
          disableTransitionOnChange
        >
          <SettingsProvider>
            <TooltipProvider delayDuration={400}>
              <Toaster>
                <a
                  href="#main"
                  className="sr-only rounded-md bg-primary font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2"
                >
                  Skip to main content
                </a>
                <SiteHeader />
                <main id="main" tabIndex={-1} className="flex flex-1 flex-col outline-none">
                  {children}
                </main>
                <HideOnRoutes paths={["/map"]}>
                  <SiteFooter />
                </HideOnRoutes>
                <OnboardingTour />
              </Toaster>
            </TooltipProvider>
          </SettingsProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
