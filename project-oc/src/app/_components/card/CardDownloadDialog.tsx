"use client";

import {useEffect, useId, useRef, type MouseEvent} from "react";
import confirmStyles from "@/hooks/useConfirm.module.css";
import styles from "./CardDownloadDialog.module.css";
import {ActionButton} from "@/components/ui/button";
import {useScrollLock} from "@/hooks/useScrollLock";
import type {CardDownloadOption} from "./cardDownloadOption";

interface CardDownloadDialogProps {
	open: boolean;
	onClose: () => void;
	option: CardDownloadOption;
	optionChange: (name: keyof CardDownloadOption, value: boolean) => void;
	/** 카드에 넣을 이름이 있는 항목만 체크박스를 보여 준다. */
	hasArtist: boolean;
	hasCreator: boolean;
	onDownload: () => void;
}

/** 프로필 제작자가 PNG에 넣을 이름을 고르는 모달. 겉모양은 useConfirm과 같은 CSS를 쓴다. */
export default function CardDownloadDialog({open, onClose, option, optionChange, hasArtist, hasCreator, onDownload}: CardDownloadDialogProps) {
	const titleId = useId();

	const dialogRef = useRef<HTMLDialogElement>(null);

	useScrollLock(open);

	useEffect(() => {
		const dialog: HTMLDialogElement | null = dialogRef.current;

		if (dialog === null) {
			return;
		}

		if (open && !dialog.open) {
			dialog.showModal();
		} else if (!open && dialog.open) {
			dialog.close();
		}
	}, [open]);

	/* ::backdrop 클릭은 dialog 자신을 target으로 만든다. 실제 내용 영역 밖을 눌렀을 때만 닫는다. */
	const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
		const dialog: HTMLDialogElement | null = dialogRef.current;

		if (dialog === null || e.target !== dialog) {
			return;
		}

		const rect: DOMRect = dialog.getBoundingClientRect();
		const insideDialog: boolean = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;

		if (!insideDialog) {
			dialog.close();
		}
	};

	return (
		<dialog ref={dialogRef} className={confirmStyles.backdrop} aria-labelledby={titleId} onClose={onClose} onClick={handleBackdropClick}>
			<h2 id={titleId} className={confirmStyles.title}>
				다운로드 옵션
			</h2>

			<div className={styles.options}>
				{hasCreator ? (
					<label>
						<input type="checkbox" checked={option.creator} onChange={(e) => optionChange("creator", e.target.checked)} />
						프로필 제작자 표시
					</label>
				) : null}

				{hasArtist ? (
					<label>
						<input type="checkbox" checked={option.artist} onChange={(e) => optionChange("artist", e.target.checked)} />
						그린 이 표시
					</label>
				) : null}
			</div>

			<div className={confirmStyles.actions}>
				<ActionButton onClick={onClose}>취소</ActionButton>

				<ActionButton styleType="attention" className={styles.download} onClick={onDownload}>
					<i className="bi bi-download" aria-hidden="true"></i>
					다운로드
				</ActionButton>
			</div>
		</dialog>
	);
}
