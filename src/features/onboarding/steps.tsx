"use client";

import { ChoiceGroup, type ChoiceOption } from "@/components/settings/choice-group";
import {
  CONTRAST_OPTIONS,
  MOTION_OPTIONS,
  TEXT_OPTIONS,
  THEME_OPTIONS,
  contrastFrom,
  motionFrom,
  textFrom,
  themeFrom,
} from "@/components/settings/display-options";
import { LockIcon, PinIcon } from "@/components/ui/icons";
import { LogoMark } from "@/components/logo";
import { NoiseBars } from "@/features/check-in/noise-bars";
import type { StudyNiceToHave } from "@/lib/settings/model";
import { useSettings } from "@/lib/settings/settings-provider";
import { useMediaQuery } from "@/lib/use-media-query";
import { CheckCards, ChoiceCards } from "./choice-cards";
import {
  TOUR_ACCESS,
  TOUR_BRIGHTNESS,
  TOUR_COPY,
  TOUR_DAYLIGHT,
  TOUR_NOISE,
  TOUR_SETTING,
  TOUR_WHEN,
  TOUR_WORK,
  ACCESS_VALUES,
  WORK_VALUES,
  displaySummary,
  studySummary,
} from "./copy";

// The body of each step. The tour frame owns the heading, progress and
// buttons; these are only the questions. Every answer is saved the moment
// it's tapped, through the same settings provider as Preferences, so leaving
// halfway keeps what was answered.

export function WelcomeStep() {
  const { signedIn } = useSettings();
  const copy = TOUR_COPY.welcome;
  return (
    <div className="flex flex-col gap-5">
      <p className="text-lg">{copy.lead}</p>
      <div className="flex flex-col gap-2">
        <p className="font-medium">{copy.plan}</p>
        <ol className="flex list-inside list-decimal flex-col gap-1 text-muted-foreground">
          <li>The screen: theme, contrast, text size and motion</li>
          <li>Sound</li>
          <li>Light and space</li>
          <li>What you need nearby</li>
        </ol>
      </div>
      <p className="flex items-start gap-3 rounded-md border border-border bg-card p-3 text-sm">
        <LockIcon className="mt-0.5 text-muted-foreground" />
        <span>{signedIn ? copy.privacy : copy.privacyDevice}</span>
      </p>
    </div>
  );
}

export function WelcomeMark() {
  return <LogoMark className="size-10 text-foreground" />;
}

// "Same as device" names what the device is set to right now, so the
// preselected answer is concrete: the tour starts from the device's own
// dark mode, contrast and motion settings.
function deviceHint(option: ChoiceOption, hint: string): ChoiceOption {
  return option.value === "system" ? { ...option, hint } : option;
}

export function ComfortStep() {
  const { settings, ready, update } = useSettings();
  const deviceDark = useMediaQuery("(prefers-color-scheme: dark)");
  const deviceMore = useMediaQuery("(prefers-contrast: more)");
  const deviceCalm = useMediaQuery("(prefers-reduced-motion: reduce)");
  const value = (current: string) => (ready ? current : "");

  return (
    <div className="flex flex-col gap-7">
      <ChoiceGroup
        heading="h3"
        legend="Theme"
        description="Dark can be easier on the eyes in low light."
        columns={3}
        value={value(settings.theme)}
        onValueChange={(next) => {
          const theme = themeFrom(next);
          if (theme) update({ theme });
        }}
        options={THEME_OPTIONS.map((option) =>
          deviceHint(option, deviceDark ? "Dark on this device" : "Light on this device"),
        )}
      />
      <ChoiceGroup
        heading="h3"
        legend="Contrast"
        description="High contrast uses black and white with stronger borders."
        columns={3}
        value={value(settings.contrast)}
        onValueChange={(next) => {
          const contrast = contrastFrom(next);
          if (contrast) update({ contrast });
        }}
        options={CONTRAST_OPTIONS.map((option) =>
          deviceHint(option, deviceMore ? "High on this device" : "Standard on this device"),
        )}
      />
      <ChoiceGroup
        heading="h3"
        legend="Text size"
        description="Makes all the words in the app bigger."
        columns={4}
        value={value(String(settings.text))}
        onValueChange={(next) => {
          const text = textFrom(next);
          if (text) update({ text });
        }}
        options={TEXT_OPTIONS}
      />
      <ChoiceGroup
        heading="h3"
        legend="Motion"
        description="Reduce motion turns off animations, like sliding panels."
        columns={2}
        value={value(settings.motion)}
        onValueChange={(next) => {
          const motion = motionFrom(next);
          if (motion) update({ motion });
        }}
        options={MOTION_OPTIONS.map((option) =>
          deviceHint(option, deviceCalm ? "Reduced on this device" : "Full motion on this device"),
        )}
      />
    </div>
  );
}

export function SoundStep({ headingId }: { headingId: string }) {
  const { settings, ready, updateStudy } = useSettings();
  return (
    <ChoiceCards
      labelledBy={headingId}
      options={TOUR_NOISE}
      value={ready ? settings.study.noise : ""}
      onValueChange={(noise) => updateStudy({ noise })}
      // The bars from the noise badge on every space, so this scale is the
      // one people see on the map.
      icons={{
        quiet: <NoiseBars level="quiet" />,
        low_noise: <NoiseBars level="low_noise" />,
        conversational: <NoiseBars level="conversational" />,
      }}
    />
  );
}

export function SpaceStep() {
  const { settings, ready, updateStudy } = useSettings();
  const study = settings.study;
  return (
    <div className="flex flex-col gap-6">
      <ChoiceCards
        legend="Brightness"
        options={TOUR_BRIGHTNESS}
        value={ready ? study.brightness : ""}
        onValueChange={(brightness) => updateStudy({ brightness })}
        columns={2}
      />
      <ChoiceCards
        legend="Daylight"
        options={TOUR_DAYLIGHT}
        value={ready ? study.daylight : ""}
        onValueChange={(daylight) => updateStudy({ daylight })}
        columns={2}
      />
      <ChoiceCards
        legend="Room"
        options={TOUR_SETTING}
        value={ready ? study.setting : ""}
        onValueChange={(setting) => updateStudy({ setting })}
        columns={1}
      />
    </div>
  );
}

// Physical access first: it decides whether a space works at all.
export function NearbyStep() {
  const { settings, ready, updateStudy } = useSettings();
  const study = settings.study;
  const chosen = ready ? study.niceToHave : [];

  // Each group edits its own part of the list and keeps the other part.
  function setGroup(group: readonly StudyNiceToHave[], next: readonly StudyNiceToHave[]) {
    const kept = study.niceToHave.filter((item) => !group.includes(item));
    updateStudy({ niceToHave: [...kept, ...next] });
  }

  return (
    <div className="flex flex-col gap-6">
      <CheckCards
        legend="Getting in and around"
        options={TOUR_ACCESS}
        value={chosen.filter((item) => (ACCESS_VALUES as readonly StudyNiceToHave[]).includes(item))}
        onValueChange={(next) => setGroup(ACCESS_VALUES, next)}
        disabled={!ready}
      />
      <CheckCards
        legend="For your work"
        options={TOUR_WORK}
        value={chosen.filter((item) => (WORK_VALUES as readonly StudyNiceToHave[]).includes(item))}
        onValueChange={(next) => setGroup(WORK_VALUES, next)}
        columns={2}
        disabled={!ready}
      />
      <CheckCards
        legend="When do you usually study?"
        hint="None picked means any time."
        options={TOUR_WHEN}
        value={ready ? study.when : []}
        onValueChange={(when) => updateStudy({ when })}
        columns={2}
        disabled={!ready}
      />
    </div>
  );
}

export function DoneStep() {
  const { settings, signedIn } = useSettings();
  const copy = TOUR_COPY.done;
  const rows = [{ term: "Screen", detail: displaySummary(settings) }, ...studySummary(settings.study)];
  return (
    <div className="flex flex-col gap-5">
      <p>{copy.lead}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border border-border bg-card p-4 text-sm">
        {rows.map((row) => (
          <div key={row.term} className="contents">
            <dt className="text-muted-foreground">{row.term}</dt>
            <dd>{row.detail}</dd>
          </div>
        ))}
      </dl>
      <p>{signedIn ? copy.saved : copy.savedDevice}</p>
      <p className="flex items-start gap-3 text-sm text-muted-foreground">
        <PinIcon className="mt-0.5" />
        <span>{copy.location}</span>
      </p>
    </div>
  );
}
