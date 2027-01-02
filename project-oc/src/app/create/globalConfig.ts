import {createClient, type EdgeConfigClient} from "@vercel/global-config";

const VERCEL_CONFIG_STORE_URL = process.env.VERCEL_CONFIG_STORE_URL;

let globalConfig: EdgeConfigClient | null = null;

try {
	globalConfig = createClient(VERCEL_CONFIG_STORE_URL);
} catch (err) {
	console.warn("[globalConfig] Global Config 연결 문자열이 없거나 잘못됨 - AI 초안 및 코멘트 판정 킬 스위치를 켜짐으로 처리하고 공지는 띄우지 않습니다.", err);

	globalConfig = null;
}

const AI_DRAFT_ENABLED = "AI_DRAFT_ENABLED" as const;
const COMMENT_JUDGE_ENABLED = "COMMENT_JUDGE_ENABLED" as const;
const NOTICE_ALERT = "NOTICE_ALERT" as const;

/* 공지는 모든 페이지가 기다리는 값이라, 저장소가 응답하지 않으면 이 시간만 기다리고 포기한다. SDK에는 제한 시간이 없다. */
const NOTICE_READ_TIMEOUT = 1000 as const;

export async function getAiDraftEnabled(): Promise<boolean> {
	try {
		if (globalConfig === null) {
			return true;
		}

		const aiDraftEnabled: boolean | undefined = await globalConfig.get(AI_DRAFT_ENABLED);

		return aiDraftEnabled === true || aiDraftEnabled === undefined;
	} catch (err) {
		console.warn("[globalConfig] AI_DRAFT_ENABLED 읽기 실패 - 켜짐으로 처리합니다.", err);

		return true;
	}
}

export async function getCommentJudgeEnabled(): Promise<boolean> {
	try {
		if (globalConfig === null) {
			return true;
		}

		const commentJudgeEnabled: boolean | undefined = await globalConfig.get(COMMENT_JUDGE_ENABLED);

		return commentJudgeEnabled === true || commentJudgeEnabled === undefined;
	} catch (err) {
		console.warn("[globalConfig] COMMENT_JUDGE_ENABLED 읽기 실패 - 켜짐으로 처리합니다.", err);

		return true;
	}
}

/** 전체 페이지 공지 값. 항목이나 연결 문자열이 없으면 null이고, 읽기에 실패하거나 제한 시간을 넘으면 던진다. 형식 검사와 캐시는 noticeAlert.ts에서 한다. */
export async function getNoticeAlertValue(): Promise<unknown> {
	if (globalConfig === null) {
		return null;
	}

	let wait: ReturnType<typeof setTimeout> | null = null;

	const promise = new Promise<void>((_, rej) => {
		wait = setTimeout(() => rej(new Error(`NOTICE_ALERT를 ${NOTICE_READ_TIMEOUT}ms 안에 읽지 못함`)), NOTICE_READ_TIMEOUT);
	});

	try {
		const result = await Promise.race([globalConfig.get(NOTICE_ALERT), promise]);

		return result ?? null;
	} finally {
		if (wait !== null) {
			clearTimeout(wait);
		}
	}
}
