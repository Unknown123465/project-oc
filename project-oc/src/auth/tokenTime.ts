/* 화면 문구에서도 쓰므로 server-only인 verificationToken.ts와 나눠 둔다. */

/** 비밀번호 재설정 링크를 쓸 수 있는 시간(분). 새 비밀번호를 제출할 때까지다. */
export const PASSWORD_RESET_TOKEN_MINUTES = 15 as const;

/** 이메일 변경 링크를 쓸 수 있는 시간(분). */
export const EMAIL_CHANGE_TOKEN_MINUTES = 15 as const;

/** 인증 메일을 보낸 뒤 다시 요청할 수 있을 때까지의 시간(분).
 *  링크를 쓸 수 있는 시간보다 짧게 둔다. 같으면 메일이 안 왔을 때 링크가 만료될 때까지 기다려야 한다. */
export const MAIL_RESEND_MINUTES = 5 as const;

/** 다시 요청할 수 있는 시각. 보낸 시각은 따로 저장하지 않으므로 만료 시각에서 거꾸로 계산한다. */
export function getResendAt(expires: Date, tokenMinutes: number): Date {
	return new Date(expires.getTime() - (tokenMinutes - MAIL_RESEND_MINUTES) * 60 * 1000);
}
