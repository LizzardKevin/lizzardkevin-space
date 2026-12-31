import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  defaultMotion, editMotion, motionGroups, motionKeys, motionParameters,
  MOTION_JUMP_EVENT, MOTION_PREVIEW_EVENT, readMotion, restoreMotion,
  setGaitPreview, subscribeMotion, toggleMotionLock, type MotionGroup, type MotionKey,
} from "../space/spaceMotionSettings";
import "./motionSettings.css";

function MotionControl({ name, value, locked }: { name: MotionKey; value: number; locked: boolean }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<string | null>(null);
  const { min, max, step, unit } = motionParameters[name];
  const label = t("settings.motion." + name);
  const text = value.toFixed(step < 1 ? 2 : 0);
  if (name === "tapRun" || name === "invert") {
    const options = name === "tapRun" ? ["motion.hold", "motion.toggle"] : ["motionBlurOff", "motionBlurOn"];
    return (
      <div className="motion-settings__row">
        <span>{label}</span>
        <div role="group" className="motion-settings__switch" aria-label={label}>
          {options.map((choice, index) => (
            <button type="button" key={choice} disabled={locked} aria-pressed={value === index}
              onClick={() => editMotion({ [name]: index })}>{t("settings." + choice)}</button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="motion-settings__row">
      <label htmlFor={"motion-" + name}>{label}</label>
      <input
        id={"motion-" + name}
        type="range" min={min} max={max} step={step} value={value} disabled={locked}
        aria-valuetext={text + " " + unit}
        onChange={event => editMotion({ [name]: event.target.valueAsNumber })}
      />
      <span className="motion-settings__value">
        <input
          type="number" min={min} max={max} step={step} value={draft ?? text} disabled={locked}
          aria-label={t("settings.motion.precision", { name: label })}
          onFocus={event => event.currentTarget.select()}
          onChange={event => {
            const input = event.currentTarget;
            setDraft(input.value);
            if (input.value && input.validity.valid) editMotion({ [name]: input.valueAsNumber });
          }}
          onBlur={event => {
            const n = event.currentTarget.valueAsNumber;
            if (Number.isFinite(n)) editMotion({ [name]: n });
            setDraft(null);
          }}
          onKeyDown={event => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
        />
        {unit}
      </span>
    </div>
  );
}

function CopyMotion({ values }: { values: ReturnType<typeof readMotion>["values"] }) {
  const { t } = useTranslation();
  const [label, setLabel] = useState("copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(JSON.stringify(values));
      setLabel("copied");
    } catch {
      setLabel("copyFailed");
    }
  }
  return <button type="button" aria-live="polite" onClick={copy}>{t("settings.motion." + label)}</button>;
}

export function MotionSettings({ visible }: { visible: boolean }) {
  const { t } = useTranslation();
  const { locked, values, saved, preview } = useSyncExternalStore(subscribeMotion, readMotion);
  const [failed, setFailed] = useState(false);
  const [group, setGroup] = useState<MotionGroup>("look");
  const keys = motionKeys.filter(key => motionParameters[key].group === group);

  useEffect(() => {
    if (!visible) return;
    return () => setGaitPreview(null);
  }, [visible]);

  function select(next: MotionGroup) {
    if (next !== "move" && next !== "steps") setGaitPreview(null);
    setGroup(next);
  }

  return (
    <div className="motion-settings">
      <div className="motion-settings__groups" role="group" aria-label={t("settings.motion.label")}>
        {motionGroups.map(item => (
          <button key={item} type="button" aria-pressed={item === group} onClick={() => select(item)}>
            {t("settings.motion.groups." + item)}
          </button>
        ))}
      </div>
      {group !== "idle" && (
        <div className="motion-settings__preview">
          {group === "look" ? (
            <>
              <span>{t("settings.motion.testLook")}</span>
              {["left", "right", "up", "down"].map(direction => (
                <button key={direction} type="button"
                  onClick={() => window.dispatchEvent(new CustomEvent(MOTION_PREVIEW_EVENT, { detail: direction }))}>
                  {t("settings.motion." + direction)}
                </button>
              ))}
            </>
          ) : (
            <>
              <span>{t("settings.motion.tryWalk")}</span>
              {group === "jump" ? (
                <button type="button" onClick={() => window.dispatchEvent(new Event(MOTION_JUMP_EVENT))}>
                  {t("settings.motion.testJump")}
                </button>
              ) : (
                (["walk", "sprint"] as const).map(mode => (
                  <button type="button" key={mode} aria-pressed={mode === preview}
                    onClick={() => setGaitPreview(mode === preview ? null : mode)}>
                    {t(mode === preview ? "settings.motion.stop" : mode === "walk" ? "settings.motion.testWalk" : "settings.motion.testRun")}
                  </button>
                ))
              )}
            </>
          )}
        </div>
      )}
      <div className="motion-settings__sliders" key={group}>
        {keys.map(name => <MotionControl key={name} name={name} value={values[name]} locked={locked} />)}
      </div>
      <div className="motion-settings__footer">
        {!locked && (
          <div className="motion-settings__resets">
            <button type="button" onClick={() => editMotion(Object.fromEntries(keys.map(k => [k, defaultMotion[k]])))}>
              {t("settings.motion.resetGroup")}
            </button>
            <button type="button" onClick={() => editMotion(defaultMotion)}>{t("settings.motion.reset")}</button>
            {saved && <button type="button" onClick={restoreMotion}>{t("settings.motion.restore")}</button>}
          </div>
        )}
        {failed && !locked && <span role="alert">{t("settings.motion.failed")}</span>}
        <div className="motion-settings__actions">
          {locked && visible && <CopyMotion values={values} />}
          <button className="motion-settings__lock" type="button" onClick={() => setFailed(!toggleMotionLock())}>
            {t(locked ? "settings.motion.unlock" : "settings.motion.lock")}
          </button>
        </div>
      </div>
    </div>
  );
}
