"use client";

import {useId} from "react";
import type {Control, FieldErrors} from "react-hook-form";
import sectionStyles from "./Section.module.css";
import styles from "./ArtistSection.module.css";
import {TextInput} from "@/components/ui/input";
import {describedBy} from "@/components/ui/aria";
import {CHAR_MAX_LENGTH, type CreateCharFormInputType} from "@/app/create/validator";

interface ArtistSectionProps {
	control: Control<CreateCharFormInputType>;
	errors: FieldErrors<CreateCharFormInputType>;
}

export default function ArtistSection({control, errors}: ArtistSectionProps) {
	const titleId = useId();

	const helpId: string = `${titleId}-help`;
	const errorId: string = `${titleId}-error`;

	return (
		<section className={sectionStyles.section} aria-labelledby={titleId}>
			<h2 id={titleId}>그린 이</h2>

			<div className={styles.field}>
				<TextInput
					name="charArtist"
					control={control}
					label="그린 이"
					ariaLabelOnly
					maxLength={CHAR_MAX_LENGTH.charArtist}
					placeholder="캐릭터를 그린 사람의 이름이나 닉네임"
					describedBy={describedBy(helpId, errors.charArtist && errorId)}
				/>

				<p id={helpId} className={styles.field_help}>
					<b>직접 그리지 않은 캐릭터일 때만 적어 주세요.</b> 직접 그렸다면 비워 두면 돼요. AI로 만든 이미지는 &quot;프로필 이미지에 AI를 사용했나요?&quot;에서 &quot;네&quot;를 골라 주세요.
					(최대&nbsp;
					{CHAR_MAX_LENGTH.charArtist}자)
				</p>

				<p id={errorId} className={sectionStyles.error_message}>
					{errors.charArtist?.message}
				</p>
			</div>
		</section>
	);
}
