"use client";

import {useState} from "react";
import {toNoticeClosedCookie} from "@/app/noticeCookie";
import styles from "./NoticeAlert.module.css";

interface NoticeBoxProps {
	id: string;
	/** 정화를 마친 HTML */
	head: string;
	/** 정화를 마친 HTML. 없으면 빈 문자열 */
	body: string;
}

export default function NoticeBox({id, head, body}: NoticeBoxProps) {
	const [closed, setClosed] = useState<boolean>(false);

	const close = (setCookie: boolean) => {
		if (setCookie) {
			document.cookie = toNoticeClosedCookie(id);
		}

		setClosed(true);
	};

	if (closed) {
		return null;
	}

	return (
		<aside className={styles.notice} aria-label="공지">
			<div className={styles.top}>
				<div className={styles.head} dangerouslySetInnerHTML={{__html: head}} />

				<div className={styles.close_group}>
					<button type="button" className={styles.close_3_day} onClick={() => close(true)}>
						3일 동안 보지 않기
					</button>

					<button type="button" className={styles.close} aria-label="공지 닫기" onClick={() => close(false)}>
						<i className="bi bi-x-lg" aria-hidden="true"></i>
					</button>
				</div>
			</div>

			<div className={styles.content}>
				<div className={styles.text}>{body && <div className={styles.body} dangerouslySetInnerHTML={{__html: body}} />}</div>
			</div>
		</aside>
	);
}
