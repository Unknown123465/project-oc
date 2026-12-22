import "server-only";
import db from "@/prisma/client";
import {getKstToday} from "@/app/create/validator";

/** 계정 하나가 하루에 요청할 수 있는 메일 수. 비밀번호 재설정과 이메일 변경을 합쳐서 센다. */
export const MAIL_DAILY_LIMIT = 5 as const;

export const MAIL_LIMIT_MESSAGE = "오늘 받을 수 있는 인증 메일을 모두 보냈어요. 내일 다시 요청해 주세요." as const;

/* 메일을 보내기 전에 횟수를 먼저 1 올린다. 성공하면 센 날짜를, 상한에 닿았으면 null을 돌려준다.

   횟수를 읽은 뒤에 올리면 동시에 온 요청이 같은 값을 읽어 상한을 넘길 수 있다.
   그래서 상한 검사를 where에 넣고, 실제로 바뀐 행 수로 통과했는지 판단한다. */
export async function claimMail(userId: string): Promise<Date | null> {
	const today: Date = getKstToday();

	/* 날짜가 바뀌었으면 0부터 다시 센다. 이미 오늘로 세고 있는 행은 건드리지 않는다.
	   null은 not 비교에 걸리지 않아 따로 적는다. */
	await db.user.updateMany({
		data: {
			mailSentOn: today,
			mailSentCount: 0,
		},
		where: {
			id: userId,
			OR: [
				{
					mailSentOn: null,
				},
				{
					mailSentOn: {
						not: today,
					},
				},
			],
		},
	});

	const updated = await db.user.updateMany({
		data: {
			mailSentCount: {
				increment: 1,
			},
		},
		where: {
			id: userId,
			mailSentOn: today,
			mailSentCount: {
				lt: MAIL_DAILY_LIMIT,
			},
		},
	});

	return updated.count === 0 ? null : today;
}

/* 메일이 나가지 않았을 때 횟수를 돌려준다. 자정을 넘겨 실패했으면 새 날짜의 횟수를 줄이지 않도록
   claimMail이 돌려준 날짜와 비교한다. 돌려주지 못해도 안내 문구는 나가야 해서 예외를 던지지 않는다. */
export async function refundMail(userId: string, claimedOn: Date): Promise<void> {
	try {
		await db.user.updateMany({
			data: {
				mailSentCount: {
					decrement: 1,
				},
			},
			where: {
				id: userId,
				mailSentOn: claimedOn,
				mailSentCount: {
					gt: 0,
				},
			},
		});
	} catch (err) {
		console.error("메일 발송 횟수 되돌리기 실패", err);
	}
}
