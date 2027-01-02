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

	const close = () => {
		document.cookie = toNoticeClosedCookie(id);

		setClosed(true);
	};

	if (closed) {
		return null;
	}

	return (
		<aside className={styles.notice} aria-label="공지">
			<div className={styles.text}>
				<div className={styles.head} dangerouslySetInnerHTML={{__html: head}} />

				{body && <div className={styles.body} dangerouslySetInnerHTML={{__html: body}} />}
			</div>

			<button type="button" className={styles.close} aria-label="공지 3일 동안 닫기" onClick={close}>
				<i className="bi bi-x-lg" aria-hidden="true"></i>
			</button>
		</aside>
	);
}
