import z from "zod";

const cardDownloadOption = z.object({
	artist: z.boolean(),
	creator: z.boolean(),
});

/** 카드를 PNG로 저장할 때 이름을 넣을지. 프로필마다 따로 두지 않고 이 브라우저에서 받는 모든 카드에 같이 쓴다. */
export type CardDownloadOption = z.infer<typeof cardDownloadOption>;

export const DEFAULT_CARD_DOWNLOAD_OPTION: Readonly<CardDownloadOption> = {
	artist: true,
	creator: true,
};

const STORAGE_KEY = "card-download-option" as const;

/** 저장된 문자열을 읽는다. 저장한 적이 없거나 손으로 고쳐 모양이 다르면 기본값(둘 다 표시)을 쓴다. */
export function parseCardDownloadOption(raw: string | null): CardDownloadOption {
	if (!raw?.trim()) {
		return DEFAULT_CARD_DOWNLOAD_OPTION;
	}

	try {
		const check = cardDownloadOption.safeParse(JSON.parse(raw));

		return check.success ? check.data : DEFAULT_CARD_DOWNLOAD_OPTION;
	} catch {
		return DEFAULT_CARD_DOWNLOAD_OPTION;
	}
}

/* 브라우저가 저장소를 막아 두면 localStorage를 읽거나 쓸 때 예외가 난다. 선택을 기억하지 못할 뿐
   카드 저장은 되어야 하므로 두 함수 모두 예외를 삼킨다. */
export function loadCardDownloadOption(): CardDownloadOption {
	try {
		return parseCardDownloadOption(localStorage.getItem(STORAGE_KEY));
	} catch {
		return DEFAULT_CARD_DOWNLOAD_OPTION;
	}
}

export function saveCardDownloadOption(option: CardDownloadOption): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(option));
	} catch {}
}
