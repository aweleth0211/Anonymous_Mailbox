import { DEFAULT_PROFILE } from "../public/js/catalog.js";

export function createInitialState() {
  return {
    version: 1,
    nextQuestionId: 1,
    profile: { ...DEFAULT_PROFILE },
    questions: [],
  };
}

export function normalizeState(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("数据文件内容无效");
  }
  const storedName = typeof input.profile?.name === "string" ? input.profile.name.trim() : "";
  const profileName =
    !storedName || storedName === "O 海落云暖暮" ? DEFAULT_PROFILE.name : storedName;
  const state = {
    version: 1,
    nextQuestionId: Number.isSafeInteger(input.nextQuestionId) && input.nextQuestionId > 0 ? input.nextQuestionId : 1,
    profile: {
      name: profileName,
      avatar: typeof input.profile?.avatar === "string" ? input.profile.avatar : null,
    },
    questions: Array.isArray(input.questions) ? input.questions.filter((item) => item && typeof item === "object") : [],
  };
  const highestId = state.questions.reduce((max, item) => {
    const id = Number.isSafeInteger(item.id) ? item.id : 0;
    return Math.max(max, id);
  }, 0);
  state.nextQuestionId = Math.max(state.nextQuestionId, highestId + 1);
  return state;
}
