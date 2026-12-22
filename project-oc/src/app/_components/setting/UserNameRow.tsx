"use client";

import {useId, useState, useTransition} from "react";
import {useForm} from "react-hook-form";
import {zodResolver} from "@hookform/resolvers/zod";
import styles from "./SettingSection.module.css";
import {ActionButton} from "@/components/ui/button";
import {TextInput} from "@/components/ui/input";
import {changeUserName} from "@/app/setting/setAccountInfo";
import {changeUserNameForm, type ChangeUserNameFormType, SAME_USER_NAME_MESSAGE} from "@/app/setting/validator";
import {USER_NAME_MAX_LENGTH, USER_NAME_MIN_LENGTH} from "@/app/signup/validator";
import {RETRY_LATER_MESSAGE} from "@/app/retryMessage";

interface UserNameRowProps {
	username: string;
	isSocial: boolean;
}

/* 변경을 누르면 이름 자리가 입력란으로 바뀌고, 버튼 자리에 취소와 제출이 나온다. */
export default function UserNameRow({username, isSocial}: UserNameRowProps) {
	const [isPending, startTransition] = useTransition();

	const baseId = useId();
	const errorId = `${baseId}-error`;

	const [currentName, setCurrentName] = useState<string>(username);

	const [editing, setEditing] = useState<boolean>(false);

	const {
		control,
		handleSubmit,
		reset,
		setError,
		formState: {errors, isSubmitting},
	} = useForm<ChangeUserNameFormType>({
		defaultValues: {userName: currentName},
		resolver: zodResolver(changeUserNameForm),
		mode: "onSubmit",
	});

	const startEdit = () => {
		reset({userName: currentName});
		setEditing(true);
	};

	const cancelEdit = () => {
		reset({userName: currentName});
		setEditing(false);
	};

	const onSubmit = async (data: ChangeUserNameFormType) => {
		/* 바뀌는 게 없으니 서버에 보내지 않는다. data.userName은 스키마가 앞뒤 공백을 잘라 둔 값이다. */
		if (data.userName === currentName) {
			setError("userName", {message: SAME_USER_NAME_MESSAGE});

			return;
		}

		startTransition(async () => {
			try {
				const result = await changeUserName(data);

				if (result.success) {
					startTransition(() => {
						setCurrentName(result.result);
						setEditing(false);
					});
				} else {
					throw new Error(result.message, {cause: true});
				}
			} catch (err) {
				startTransition(() => {
					setError("userName", {
						message: err instanceof Error && err.cause === true ? err.message : `바꾸는 중에 문제가 생겼어요. ${RETRY_LATER_MESSAGE}`,
					});
				});
			}
		});
	};

	return (
		<div className={styles.row}>
			<dt>사용자 이름</dt>

			{editing ? (
				<dd className={styles.value}>
					<form className={styles.inline_form} onSubmit={handleSubmit(onSubmit)} noValidate>
						<TextInput
							name="userName"
							control={control}
							label="새 사용자 이름"
							ariaLabelOnly
							height={40}
							maxLength={USER_NAME_MAX_LENGTH}
							autoComplete="username"
							spellCheck={false}
							disabled={isSubmitting || isPending}
							describedBy={errors.userName ? errorId : undefined}
						/>

						<p id={errorId} className={`${styles.message} ${styles.error}`} aria-live="polite">
							{errors.userName?.message}
						</p>
					</form>

					{!isSocial ? (
						<small>
							{USER_NAME_MIN_LENGTH}~{USER_NAME_MAX_LENGTH}자로 입력해 주세요.
							{"\n"}
							바꾸면 다음 로그인부터 <span>새 이름으로</span> 입력해야 해요.
						</small>
					) : null}
				</dd>
			) : (
				<dd className={styles.value}>
					<span className={styles.text}>{currentName}</span>
					{!isSocial ? <small>로그인할 때 쓰는 이름이에요.</small> : null}
				</dd>
			)}

			<dd className={styles.action}>
				{editing ? (
					<div className={styles.action_group}>
						<ActionButton onClick={cancelEdit} disabled={isSubmitting || isPending}>
							취소
						</ActionButton>

						<ActionButton styleType="attention" onClick={handleSubmit(onSubmit)} disabled={isSubmitting || isPending}>
							{isSubmitting || isPending ? "변경 중" : "변경"}
						</ActionButton>
					</div>
				) : (
					<ActionButton onClick={startEdit}>변경</ActionButton>
				)}
			</dd>
		</div>
	);
}
