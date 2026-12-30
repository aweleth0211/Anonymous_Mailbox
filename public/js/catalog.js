/**
 * 提问箱的公开内容表：前后端共用，避免分类与校验不一致。
 * 这里的文字是产品文案，可整体替换，但不要改变 key。
 */
export const UNLOCK_THRESHOLD = 6;

export const DEFAULT_PROFILE = Object.freeze({
  name: "O 海落云暖暮",
  avatar: null,
});

export const EXTRA_NOTICE = Object.freeze({
  A4: "那是另外的价钱！",
  B1: "放心吧，选择隐藏后我不会在直播里念，抱抱你，辛苦啦！",
});

export const HIDE_ELIGIBLE_LEAF = "B1";

export const BRANCHES = Object.freeze([
  {
    key: "A",
    label: "当然是斯普拉遁相关",
    children: [
      { key: "A1", label: "我打喷有些迷茫，想问一些问题" },
      { key: "A2", label: "想认真讨论游戏理解" },
      { key: "A3", label: "询问对某些武器的看法" },
      { key: "A4", label: "主包能不能陪我玩？" },
      { key: "A5", label: "主包你的活动办得怎么样？哎我有一计！" },
      { key: "A6", label: "上面的都不是，其他方面" },
    ],
  },
  {
    key: "B",
    label: "对主包个人感兴趣",
    children: [
      { key: "B1", label: "想倾诉自己目前的烦恼（可选择隐藏）" },
      { key: "B2", label: "想更了解主包" },
      { key: "B3", label: "其他，我有其他想问的内容" },
    ],
  },
  {
    key: "C",
    label: "或许是一些严肃的话题",
    children: [
      { key: "C1", label: "想进行一些人生观价值观的碰撞" },
      {
        key: "C2",
        label: "我有别的想问的（真的吗真的要为难主包这个文盲吗？但我很期待大家会问什么！）",
      },
    ],
  },
  {
    key: "D",
    label: "嘎达嘎达",
    children: [
      { key: "D1", label: "奶龙" },
      { key: "D2", label: "干嘛......" },
      { key: "D3", label: "哦嘿嘿嘿嘿嘿" },
      { key: "D4", label: "几个选项无差分但我就是想分了" },
      { key: "D5", label: "主播读这个" },
    ],
  },
]);

export const BRANCH_BY_KEY = new Map(BRANCHES.map((branch) => [branch.key, branch]));

export const LEAF_BY_KEY = new Map(
  BRANCHES.flatMap((branch) => branch.children.map((leaf) => [leaf.key, { ...leaf, branchKey: branch.key }])),
);

export const BRANCH_OPTION_INDEX = new Map(
  BRANCHES.flatMap((branch) => [
    [branch.key, branch.key],
    ...branch.children.map((leaf) => [leaf.key, leaf.key.slice(branch.key.length)]),
  ]),
);

export function isValidBranchPath(path) {
  if (!Array.isArray(path) || path.length !== 2) return false;
  const [branchKey, leafKey] = path;
  const branch = BRANCH_BY_KEY.get(branchKey);
  return Boolean(branch && branch.children.some((leaf) => leaf.key === leafKey));
}

export function isLeafKey(key) {
  return LEAF_BY_KEY.has(key);
}

export function pathForLeaf(leafKey) {
  const leaf = LEAF_BY_KEY.get(leafKey);
  return leaf ? [leaf.branchKey, leaf.key] : null;
}

export function leafForPath(path) {
  if (!isValidBranchPath(path)) return null;
  return LEAF_BY_KEY.get(path[1]) ?? null;
}

export function branchForLeaf(leafKey) {
  return LEAF_BY_KEY.get(leafKey)?.branchKey ?? null;
}

export function isValidBranchOptionKey(key) {
  return BRANCH_BY_KEY.has(key) || LEAF_BY_KEY.has(key);
}

export function labelForPath(path) {
  if (!isValidBranchPath(path)) return null;
  const branch = BRANCH_BY_KEY.get(path[0]);
  const leaf = LEAF_BY_KEY.get(path[1]);
  return {
    branchKey: branch.key,
    branchLabel: branch.label,
    leafKey: leaf.key,
    leafNumber: leaf.key.slice(branch.key.length),
    leafLabel: leaf.label,
  };
}
