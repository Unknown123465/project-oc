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

/** 전체 페이지 공지 값. 항목이나 연결 문자열이 없으면 null이고, 읽기에 실패하면 던진다. 형식 검사와 캐시는 noticeAlert.ts에서 한다. */
export async function getNoticeAlertValue(): Promise<unknown> {
	return (await globalConfig?.get(NOTICE_ALERT)) ?? null;
}
