// node tools/site/export.ts（hiragana-mahjong）で src/core/yaku.ts から書き出したもの。手で直さない
//#region src/core/yaku.ts
/** カテゴリのデータから lookup を作る。一覧にない小分類があれば（データの誤りなので）Error を投げる */
function createCategoryLookup(data) {
	const bySmall = new Map(data.categories.map((c) => [c.small, c]));
	const byReading = /* @__PURE__ */ new Map();
	for (const [reading, smalls] of Object.entries(data.words)) byReading.set(reading, smalls.map((small) => {
		const category = bySmall.get(small);
		if (category === void 0) throw new Error(`不明な小分類: ${reading} の ${small}`);
		return category;
	}));
	return (reading) => byReading.get(reading) ?? [];
}
const HAN = {
	big: [
		0,
		0,
		1,
		2,
		4
	],
	small: [
		0,
		0,
		2,
		4,
		8
	]
};
const YAKUMAN_COUNT = 5;
const keyOf = (p) => p.level === "big" ? `big:${p.big}` : `small:${p.big}/${p.small}`;
/** 1語の割り当て先の候補。どこにも入れない（null）、持っている小分類、その大分類 */
function optionsOf(categories) {
	const options = [null];
	const seen = /* @__PURE__ */ new Set();
	for (const { big, small } of categories) for (const p of [{
		level: "small",
		big,
		small
	}, {
		level: "big",
		big,
		small: null
	}]) if (!seen.has(keyOf(p))) {
		seen.add(keyOf(p));
		options.push(p);
	}
	return options;
}
function evaluate(words, picks) {
	const groups = /* @__PURE__ */ new Map();
	for (const [i, p] of picks.entries()) {
		if (p === null) continue;
		const group = groups.get(keyOf(p)) ?? {
			...p,
			words: [],
			han: 0,
			yakuman: 0
		};
		group.words.push(words[i]);
		groups.set(keyOf(p), group);
	}
	const result = {
		han: 0,
		yakuman: 0,
		groups: []
	};
	for (const g of groups.values()) {
		if (g.words.length >= 5) {
			g.yakuman = g.level === "small" ? 2 : 1;
			result.yakuman = g.yakuman;
		} else {
			g.han = HAN[g.level][g.words.length] ?? 0;
			result.han += g.han;
		}
		if (g.han > 0 || g.yakuman > 0) result.groups.push(g);
	}
	if (result.yakuman > 0) {
		result.han = 0;
		result.groups = result.groups.filter((g) => g.yakuman > 0);
	}
	return result;
}
/** 割り当ての良さ。役満の倍数・翻・いちばん大きいグループの語数・役に数えた語数の順に比べる */
function rankOf(yaku) {
	const sizes = yaku.groups.map((g) => g.words.length);
	return [
		yaku.yakuman,
		yaku.han,
		Math.max(0, ...sizes),
		sizes.reduce((a, b) => a + b, 0)
	];
}
const better = (a, b) => {
	for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
	return false;
};
/**
* 役の判定。1語は1つのグループにだけ入れ、同じカテゴリの語はまとめて1つのグループとして数える。
* 割り当ては、役満（ダブル役満）が最優先、次に翻が最も多くなる組み合わせを総当たりで選ぶ。
* 満貫以上は基本点が同じでも、翻が多い方を選ぶ。翻も同じなら、語の多いグループを作る方（いか・いちご・みかん は 果物×2 より 食べ物×3。
* 手牌の役の表示で、役満へ近い方を見せるため）、それも同じなら先に見つけたもの
*/
function evaluateYaku(words, lookup) {
	const options = words.map((w) => optionsOf(lookup(w)));
	const picks = [];
	let best = {
		han: 0,
		yakuman: 0,
		groups: []
	};
	let bestRank = rankOf(best);
	const search = (i) => {
		if (i === words.length) {
			const yaku = evaluate(words, picks);
			const rank = rankOf(yaku);
			if (better(rank, bestRank)) {
				best = yaku;
				bestRank = rank;
			}
			return;
		}
		for (const option of options[i]) {
			picks[i] = option;
			search(i + 1);
		}
	};
	search(0);
	return best;
}
/** 役満になる局の状況の役（天和・地和。docs/spec.md「点数」） */
const YAKUMAN_BONUSES = ["tenhou", "chiihou"];
/** 局の状況の役に役満（天和・地和）があるか */
const hasBonusYakuman = (bonuses) => bonuses.some((b) => YAKUMAN_BONUSES.includes(b));
/**
* アガリの役。カテゴリの役（evaluateYaku）に、天和・地和の役満を重ねる。カテゴリの役満と重なれば1つ上げ、ダブル役満を上限にする。
* 点数・結果の札・演出・実績はこれで見る
*/
function winYaku(result, lookup) {
	const yaku = evaluateYaku(result.words, lookup);
	if (!hasBonusYakuman(result.bonuses)) return yaku;
	return {
		...yaku,
		yakuman: yaku.yakuman === 0 ? 1 : 2
	};
}
/**
* 手牌でできている語（単語になった枠と公開した語）の役を、結果の札と同じ割り当てで返す。
* できている語だけから出すので、まだ見つけていない語のヒントにはならない
*/
function handYaku(words, lookup) {
	const used = /* @__PURE__ */ new Set();
	return evaluateYaku(words, lookup).groups.map((g) => {
		const indices = g.words.map((w) => {
			const i = words.findIndex((x, j) => x === w && !used.has(j));
			used.add(i);
			return i;
		});
		const reach = g.words.length === 4 ? g.level === "small" ? 2 : 1 : 0;
		return {
			...g,
			indices,
			reach
		};
	});
}
//#endregion
export { HAN, YAKUMAN_BONUSES, YAKUMAN_COUNT, createCategoryLookup, evaluateYaku, handYaku, hasBonusYakuman, winYaku };
