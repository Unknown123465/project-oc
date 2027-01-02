"use client";

import type {ReactNode} from "react";
import type {FieldErrors, UseFormRegister} from "react-hook-form";
import sectionStyles from "./Section.module.css";
import styles from "./ChoiceSection.module.css";
import type {CreateCharFormInputType} from "@/app/create/validator";
import {describedBy} from "@/components/ui/aria";

interface Choice {
	value: string;
	title: string;
	description?: string;
	defaultChecked?: boolean;
}

interface ChoiceSectionProps {
	headingId: string;
	heading: string;
	required?: boolean;
	warning?: string;
	/** 고르기 전에 알아야 할 안내. 링크를 넣을 수 있게 문자열로 좁히지 않는다. */
	help?: ReactNode;
	name: "aiUsed" | "publicMode" | "creatorVisible" | "quizAiAllowed";
	choices: Choice[];
	/** 고를 수 없게 막고 회색으로 보여 준다. 폼에 들어 있는 값은 그대로 남는다. */
	disabled?: boolean;
	/** 사용자가 선택지를 고를 때마다 고른 값을 받는다. */
	onValueChange?: (value: string) => void;
	register: UseFormRegister<CreateCharFormInputType>;
	errors: FieldErrors<CreateCharFormInputType>;
}

export default function ChoiceSection({headingId, heading, required, warning, help, name, choices, disabled, onValueChange, register, errors}: ChoiceSectionProps) {
	const warningId: string = `${headingId}-warning`;
	const helpId: string = `${headingId}-help`;
	const errorId: string = `${headingId}-error`;

	return (
		<section className={sectionStyles.section} aria-labelledby={headingId}>
			<h2 id={headingId}>
				{heading} {required ? <span className={sectionStyles.required}>*</span> : null}
			</h2>

			{warning ? (
				<p id={warningId} className={styles.warning}>
					{warning}
				</p>
			) : null}

			{help ? (
				<p id={helpId} className={styles.help}>
					{help}
				</p>
			) : null}

			{/* 경고, 안내, 오류는 선택지 하나가 아니라 묶음 전체에 걸린 설명이라 여기에 건다.
			    라디오마다 걸면 같은 문구를 선택지 수만큼 되풀이해 읽는다. 또 role 없는
			    div는 접근성 트리에서 generic이라 aria-describedby가 노출되지 않으므로,
			    묶음이라는 사실을 radiogroup으로 먼저 밝혀 둬야 한다. */}
			<div
				className={styles.choice_list}
				role="radiogroup"
				aria-labelledby={headingId}
				aria-required={required}
				aria-describedby={describedBy(warning && warningId, help ? helpId : undefined, errors[name] && errorId)}>
				{choices.map((choice) => (
					<label className={styles.choice_card} key={choice.value}>
						{/* disabled를 register에 넘기면 react-hook-form이 값을 undefined로 바꿔 검증에 걸리므로 input에 직접 준다. */}
						<input
							type="radio"
							value={choice.value}
							defaultChecked={choice.defaultChecked}
							{...register(name, {onChange: (event) => onValueChange?.(event.target.value)})}
							disabled={disabled}
						/>

						<span>
							<b>{choice.title}</b>

							{choice.description ? <small>{choice.description}</small> : null}
						</span>
					</label>
				))}
			</div>

			<p id={errorId} className={sectionStyles.error_message}>
				{errors[name]?.message}
			</p>
		</section>
	);
}
