/** 바뀐 개인정보 처리방침과 이용 정책의 시행일(한국 시간). 공지(Global Config의 NOTICE_ALERT)가 운영 사이트에 올라간 날부터 7일 이상 지난 날이어야 한다. */
export const POLICY_EFFECTIVE_DATE = "2027-01-09" as const;

const [year, month, day] = POLICY_EFFECTIVE_DATE.split("-").map((date) => parseInt(date, 10));

/** 화면과 본문에 적는 시행일. 예: 2027년 1월 9일 */
export const POLICY_EFFECTIVE_LABEL: string = `${year}년 ${month}월 ${day}일`;
