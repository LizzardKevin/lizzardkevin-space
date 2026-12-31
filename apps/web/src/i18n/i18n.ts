import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { generatedResources } from "../generated/i18nResources.generated.ts";
import { readInitialLanguage } from "./resolveInitialLanguage";

export const runtimeResourceAugmentation = {
  en: {
    settings: {
      quality: "Effects",
      replayControls: "Replay movement tutorial",
      backgroundMusic: "Gallery music",
      qualityFull: "Full",
      qualitySimplified: "Simplified",
      motionBlur: "Motion blur",
      motionBlurOn: "On",
      motionBlurOff: "Off",
      motion: {
        label: "Walk & camera", resume: "Back to gallery", tryWalk: "WASD to move",
        groups: { look: "View", move: "Move", steps: "Gait", idle: "Rest", jump: "Jump" },
        left: "Left", right: "Right", up: "Up", down: "Down", testLook: "Test mouse",
        testWalk: "Walk in place", testRun: "Run in place", testJump: "Test jump", stop: "Stop",
        fov: "Vertical FOV", sensitivity: "Sensitivity", vertical: "Vertical scale", invert: "Invert mouse Y",
        keyTurn: "Arrow turn", delay: "Look delay", rebound: "Rebound", lean: "Turn tilt", leanTime: "Tilt response",
        walk: "Walk speed", sprint: "Run speed", tapRun: "Shift to run", hold: "Hold", toggle: "Toggle",
        strafe: "Strafing", reverse: "Backwards", acceleration: "Acceleration", braking: "Braking", sprintFov: "Run FOV boost",
        amount: "Overall motion", stride: "Step length", bob: "Head bob", sway: "Side sway", surge: "Forward sway", shift: "Strafe shift",
        runMotion: "Run motion", stepBlend: "Step easing", eye: "Eye height", breathing: "Breath rise",
        breaths: "Breath rate", drift: "Idle sway", restDelay: "Rest delay", restBlend: "Breath easing",
        stairs: "Stair easing", jumpHeight: "Jump height", jumpTime: "Hang time", airControl: "Air control",
        landing: "Landing dip", landingTime: "Recovery", reset: "Reset all", resetGroup: "Reset group",
        restore: "Revert to saved", lock: "Save & lock", unlock: "Unlock to edit", precision: "{{name}} value",
        copy: "Copy settings", copied: "Copied", copyFailed: "Could not copy",
        failed: "Could not save on this device.",
      },
    },
    space: {
      rendererUnavailableTitle: "Renderer unavailable",
      resumeControls: "Release Alt or click the gallery to continue",
      loadingGallery: "Loading the gallery",
      readyToEnter: "Ready to enter",
      bootFailed: "The gallery could not load.",
      rendererUnavailableBody: "Unable to initialize a WebGPU or WebGL2 renderer.",
      retry: "Retry",
      selector: { previous: "Q previous", next: "E next", occupied: "Please step away from the platform before switching." },
      exploration: {
        label: "EXPLORE",
        tasks: {
          the_long_way: "THE LONG WAY",
          whats_above: "WHAT'S ABOVE",
          whats_below: "WHAT'S BELOW",
          let_the_room_settle: "LET THE ROOM SETTLE",
          three_encounters: "THREE ENCOUNTERS",
          dont_look_away: "DON'T LOOK AWAY",
          next_scene: "NEXT SCENE",
          beyond_the_barrier: "IN THE FRAME",
        },
      },
    },
  },
  zh: {
    settings: {
      quality: "效果",
      replayControls: "重看操作教学",
      backgroundMusic: "展厅配乐",
      qualityFull: "完整",
      qualitySimplified: "简化",
      motionBlur: "动态模糊",
      motionBlurOn: "开启",
      motionBlurOff: "关闭",
      motion: {
        label: "行走与视角", resume: "回到展厅", tryWalk: "WASD 走动",
        groups: { look: "视角", move: "移动", steps: "步态", idle: "呼吸", jump: "起落" },
        left: "向左", right: "向右", up: "向上", down: "向下", testLook: "模拟鼠标",
        testWalk: "原地试走", testRun: "原地试跑", testJump: "试跳", stop: "停止预览",
        fov: "垂直视野", sensitivity: "鼠标灵敏度", vertical: "上下灵敏度", invert: "反转鼠标上下",
        keyTurn: "方向键转速", delay: "视角延迟", rebound: "转向回弹", lean: "转向侧倾", leanTime: "侧倾响应时间",
        walk: "步行速度", sprint: "跑步速度", tapRun: "Shift 跑步", hold: "按住", toggle: "点按切换",
        strafe: "横移速度", reverse: "后退速度", acceleration: "起步加速", braking: "停步减速", sprintFov: "跑动视野增量",
        amount: "晃动总量", stride: "步幅", bob: "上下颠簸", sway: "左右摆幅", surge: "前后摆幅", shift: "横移重心偏移",
        runMotion: "跑步晃动倍率", stepBlend: "步态过渡时间", eye: "视线高度", breathing: "呼吸起伏",
        breaths: "呼吸频率", drift: "静止侧摆", restDelay: "停步后等待", restBlend: "呼吸过渡时间",
        stairs: "楼梯缓冲", jumpHeight: "跳跃高度", jumpTime: "滞空时间倍率", airControl: "空中控制",
        landing: "落地缓冲幅度", landingTime: "落地恢复时间", reset: "全部复位", resetGroup: "本组复位",
        restore: "回到已保存值", lock: "保存并锁定", unlock: "解锁调整", precision: "{{name}}数值",
        copy: "复制参数", copied: "已复制", copyFailed: "复制失败",
        failed: "无法在此设备上保存设置。",
      },
    },
    space: {
      rendererUnavailableTitle: "渲染器不可用",
      resumeControls: "松开 Alt 或点击展厅继续",
      loadingGallery: "加载场馆",
      readyToEnter: "准备进入",
      bootFailed: "暂时无法加载场馆。",
      rendererUnavailableBody: "无法初始化 WebGPU 或 WebGL2 渲染器。",
      retry: "重试",
      selector: { previous: "Q 上一件", next: "E 下一件", occupied: "请先离开展台，再切换展品。" },
      exploration: {
        label: "探索",
        tasks: {
          the_long_way: "漫长路径",
          whats_above: "头顶有什么",
          whats_below: "脚下有什么",
          let_the_room_settle: "等待空间安静",
          three_encounters: "三次相遇",
          dont_look_away: "别移开视线",
          next_scene: "下一幕",
          beyond_the_barrier: "入画",
        },
      },
    },
  },
} as const;

export const runtimeRouteResourceAugmentation = {
  en: {
    notFound: "404 — Page not found",
    browseWorks: "Browse works",
    viewProfile: "Profile",
    enterSpace: "Enter Space",
    enterStudio: "Enter Studio",
    spaceIntro: "Walk through the gallery",
    studioIntro: "Projects and profile",
  },
  zh: {
    notFound: "404 — 页面不存在",
    browseWorks: "浏览作品",
    viewProfile: "个人档案",
    enterSpace: "进入 SPACE",
    enterStudio: "进入 STUDIO",
    spaceIntro: "第一人称漫游展厅",
    studioIntro: "选看作品与个人简介",
  },
} as const;

export const resources = {
  en: {
    translation: {
      ...generatedResources.en.translation,
      settings: {
        ...generatedResources.en.translation.settings,
        ...runtimeResourceAugmentation.en.settings,
      },
      space: {
        ...generatedResources.en.translation.space,
        ...runtimeResourceAugmentation.en.space,
      },
      route: runtimeRouteResourceAugmentation.en,
    },
  },
  zh: {
    translation: {
      ...generatedResources.zh.translation,
      settings: {
        ...generatedResources.zh.translation.settings,
        ...runtimeResourceAugmentation.zh.settings,
      },
      space: {
        ...generatedResources.zh.translation.space,
        ...runtimeResourceAugmentation.zh.space,
      },
      route: runtimeRouteResourceAugmentation.zh,
    },
  },
};

i18n.use(initReactI18next).init({
  resources,
  lng: readInitialLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

function syncDocumentLanguage(language: string | undefined) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = language?.startsWith("zh") ? "zh" : "en";
}

syncDocumentLanguage(i18n.resolvedLanguage ?? i18n.language);
i18n.on("languageChanged", syncDocumentLanguage);

export default i18n;
