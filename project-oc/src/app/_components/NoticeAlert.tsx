import {cookies} from "next/headers";
import {getNotice} from "@/app/noticeAlert";
import {NOTICE_CLOSED_COOKIE} from "@/app/noticeCookie";
import NoticeBox from "./NoticeBox";

/* 문구와 기간은 Vercel Global Config의 NOTICE_ALERT에서 바꾼다. 닫았는지를 서버에서 확인해야
   이미 닫은 공지가 잠깐 나타났다 사라지지 않는다. */
export default async function NoticeAlert() {
	const closedId: string | undefined = (await cookies()).get(NOTICE_CLOSED_COOKIE)?.value;

	const notice = await getNotice(closedId);

	return notice ? <NoticeBox key={notice.id} {...notice} /> : null;
}
