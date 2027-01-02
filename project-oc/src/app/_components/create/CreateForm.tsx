"use client";

import sectionStyles from "./Section.module.css";
import styles from "./CreateForm.module.css";
import ImageUploadField from "./ImageUploadField";
import CoreInfoSection from "./CoreInfoSection";
import ColorSection from "./ColorSection";
import ArtistSection from "./ArtistSection";
import ChoiceSection from "./ChoiceSection";
import {SubmitButton, LinkButton} from "@/components/ui/button";
import {
	useWatch,
	type Control,
	type FieldErrors,
	type UseFormHandleSubmit,
	type UseFormRegister,
	type UseFormSetError,
	type UseFormSetValue,
	type UseFormSetValues,
} from "react-hook-form";
import {createCharForm, editCharForm, EditCharFormType, onlyBlankRegex, type CreateCharFormInputType} from "@/app/create/validator";
import {useId, useTransition} from "react";
import Link from "next/link";
import {unstable_rethrow, useParams, useSearchParams} from "next/navigation";
import {createCharAction, editCharAction} from "@/app/create/action";
import {createUploadURLAction, editUploadURLAction} from "@/app/create/uploadAction";
import {RETRY_LATER_MESSAGE} from "@/app/retryMessage";
import {IMAGE_UPLOAD_TYPE} from "@/app/create/imageEditor";
import useConfirm from "@/hooks/useConfirm";

/* 업로드 주소를 받는 서버 액션이 예외를 던졌을 때(네트워크 끊김, 429 등) 실패 응답 대신 쓰는 값. */
const UPLOAD_URL_FAILURE = {
	success: false,
	message: `이미지 업로드를 준비하지 못했어요. ${RETRY_LATER_MESSAGE}`,
} as const;

const SELF_ARTIST_VALUE_CONFIRM = {
	title: "그린 이를 이대로 둘까요?",
	message: {
		create: "직접 그린 캐릭터라면 그린 이를 비워 두는 걸 권장해요. 취소를 누르고 그린 이를 지운 뒤 다시 완성해 주세요.",
		edit: "직접 그린 캐릭터라면 그린 이를 비워 두는 걸 권장해요. 취소를 누르고 그린 이를 지운 뒤 다시 수정해 주세요.",
	},
} as const;

function removeBlank(value: string): string {
	return value.replaceAll(onlyBlankRegex, "");
}

interface CreateFormProps {
	control: Control<CreateCharFormInputType>;
	register: UseFormRegister<CreateCharFormInputType>;
	handleSubmit: UseFormHandleSubmit<CreateCharFormInputType>;
	setError: UseFormSetError<CreateCharFormInputType>;
	setValue: UseFormSetValue<CreateCharFormInputType>;
	setValues: UseFormSetValues<CreateCharFormInputType>;
	errors: FieldErrors<CreateCharFormInputType>;
	isSubmitting: boolean;
	/** 오늘 남은 AI 초안 횟수. ImageUploadField를 거쳐 초안 모달이 쓴다. */
	aiDraftRemaining: number;
	aiDraftEnabled: boolean;
	editable: boolean;
	backURL?: string;
	username: string;
	prevCharArtist?: string;
	/** 사용자가 마지막으로 고른 스무고개 AI 사용 여부. 비공개라서 고정된 값은 들어가지 않는다. */
	lastQuizAiAllowed: CreateCharFormInputType["quizAiAllowed"];
	setLastQuizAiAllowed: (value: CreateCharFormInputType["quizAiAllowed"]) => void;
}

export default function CreateForm({
	control,
	register,
	handleSubmit,
	setError,
	setValue,
	setValues,
	errors,
	isSubmitting,
	aiDraftRemaining,
	aiDraftEnabled,
	editable,
	backURL = "/",
	username,
	prevCharArtist,
	lastQuizAiAllowed,
	setLastQuizAiAllowed,
}: CreateFormProps) {
	const param = useParams();
	const query = useSearchParams();

	const {start, component} = useConfirm({confirmLabel: "확인", cancelLabel: "취소"});

	const [isPending, startTransition] = useTransition();

	const aiHeadingId = useId();
	const visibilityHeadingId = useId();
	const creatorHeadingId = useId();
	const quizAiHeadingId = useId();

	const isPrivate: boolean = useWatch({control, name: "publicMode"}) === "2";

	/* 비공개로 바꾸면 스무고개 AI 사용을 "허용 안 함"으로 고정한다. 비공개에서 벗어나면 마지막으로 고른 값으로 되돌린다. */
	const changePublicMode = (publicMode: string) => {
		if (publicMode === "2") {
			setValue("quizAiAllowed", "0", {shouldValidate: true});
		} else if (isPrivate) {
			setValue("quizAiAllowed", lastQuizAiAllowed);
		}
	};

	const selfUserName: string[] = [
		/* 공백을 지운 값과 비교하므로 원소도 붙여 쓴다. */
		"본인",
		"나",
		"저",
		"내가",
		"제가",
		"자신",
		"자기자신",
		"나자신",
		"제작자",
		"프로필제작자",
		"작성자",
		"오너",
		"오너본인",
		"캐릭터주인",
		"직접",
		"직접그림",
		"직접그렸음",
		"직접그렸어요",
		"내가그림",
		"제가그림",
		"내가직접그림",
		"제가직접그림",
		"본인그림",
		"본인이그림",
		"본인이직접그림",
		"내그림",
		"제그림",
		"자작",
		"자작그림",
		"자급자족",
		username.replaceAll(onlyBlankRegex, ""),
	];

	const createSubmit = async (data: unknown) => {
		const check = createCharForm.safeParse(data);

		if (!check.success) {
			setError("root", {
				message: check.error.issues[0].message,
			});

			return;
		}

		const {charImage, ...charData} = check.data;

		/* refine이 Blob임을 보장하지만 nullable이 붙어 있어 타입은 좁혀지지 않는다. */
		if (charImage === null) {
			setError("root", {
				message: "캐릭터 이미지를 업로드해 주세요.",
			});

			return;
		}

		const charArtist: string = removeBlank(charData.charArtist);

		if (charArtist && selfUserName.includes(charArtist)) {
			const confirmResult = await start(SELF_ARTIST_VALUE_CONFIRM.title, SELF_ARTIST_VALUE_CONFIRM.message.create);

			if (!confirmResult) {
				return;
			}
		}
		/* 이미지는 서버를 거치지 않고 브라우저에서 R2로 곧장 올린다. 서버 액션 본문
		   제한(1MB)과 Vercel 요청 본문 제한(4.5MB)에 걸리지 않게 하기 위함이고,
		   서버 액션에는 업로드 결과 파일 이름만 넘어간다. */
		const issued = await createUploadURLAction({publicMode: charData.publicMode, size: charImage.size}).catch(() => UPLOAD_URL_FAILURE);

		if (!issued.success) {
			setError("root", {
				message: issued.message,
			});

			return;
		}

		try {
			const uploaded: Response = await fetch(issued.uploadURL, {
				method: "PUT",
				body: charImage,
				/* 서명에 박힌 값과 어긋나면 R2가 거부하므로 그대로 맞춰 보낸다. */
				headers: {
					"Content-Type": IMAGE_UPLOAD_TYPE,
				},
			});

			if (!uploaded.ok) {
				throw new Error();
			}
		} catch {
			setError("root", {
				message: "이미지를 올리지 못했어요. 잠시 후 다시 시도해 주세요.",
			});

			return;
		}

		startTransition(async () => {
			try {
				/* 이 시점부터 R2에는 파일이 올라가 있다. 등록이 실패하면 서버 액션이 그
		   		파일을 지우고 돌아오므로 여기서 따로 정리하지 않는다. */
				const result = await createCharAction({...charData, charImageName: issued.imageName});

				if (!result.success) {
					setError("root", {
						message: result.message,
					});
				}
			} catch (err) {
				unstable_rethrow(err);

				setError("root", {
					message: `등록하지 못했어요. ${RETRY_LATER_MESSAGE}`,
				});
			}
		});
	};

	const editSubmit = async (data: unknown, uuid: string) => {
		const check = editCharForm.safeParse(data);

		if (!check.success) {
			setError("root", {
				message: check.error.issues[0].message,
			});

			return;
		}

		const {charImage, ...charData} = check.data;

		const charArtist: string = removeBlank(charData.charArtist);

		if (charArtist && prevCharArtist !== charData.charArtist && selfUserName.includes(charArtist)) {
			const confirmResult = await start(SELF_ARTIST_VALUE_CONFIRM.title, SELF_ARTIST_VALUE_CONFIRM.message.edit);

			if (!confirmResult) {
				return;
			}
		}

		let imageName: string | null = null;

		if (charImage !== null) {
			const issued = await editUploadURLAction({
				uuid,
				publicMode: charData.publicMode,
				size: charImage.size,
			}).catch(() => UPLOAD_URL_FAILURE);

			if (!issued.success) {
				setError("root", {
					message: issued.message,
				});

				return;
			}

			try {
				const uploaded: Response = await fetch(issued.uploadURL, {
					method: "PUT",
					body: charImage,
					headers: {
						"Content-Type": IMAGE_UPLOAD_TYPE,
					},
				});

				if (!uploaded.ok) {
					throw new Error();
				}

				imageName = issued.imageName;
			} catch {
				setError("root", {
					message: "이미지를 올리지 못했어요. 잠시 후 다시 시도해 주세요.",
				});

				return;
			}
		}

		let link: string | null = query.get("link");

		link = link === "profile" || link === "mylist" ? link : "profile";

		startTransition(async () => {
			try {
				const result = await editCharAction({...charData, charImageName: imageName, uuid}, link === "mylist" ? backURL : `/template/${uuid}`);

				if (!result.success) {
					setError("root", {
						message: result.message,
					});
				}
			} catch (err) {
				unstable_rethrow(err);

				setError("root", {
					message: `수정하지 못했어요. ${RETRY_LATER_MESSAGE}`,
				});
			}
		});
	};

	const onSubmit = async (data: CreateCharFormInputType | EditCharFormType) => {
		if (!editable) {
			await createSubmit(data);
		} else if (editable && typeof param.uuid === "string") {
			await editSubmit(data, param.uuid);
		} else {
			setError("root", {
				message: "수정할 원본 프로필을 찾지 못했어요. 다시 시도해 주세요.",
			});
		}
	};

	let submitButtonMessage: string = "";

	if (!editable) {
		submitButtonMessage = isSubmitting || isPending ? "제출 중" : "프로필 완성";
	} else {
		submitButtonMessage = isSubmitting || isPending ? "수정 중" : "프로필 수정";
	}

	return (
		<>
			{component}

			<form className={styles.form} onSubmit={handleSubmit(onSubmit)}>
				<ImageUploadField control={control} errors={errors} setValue={setValue} setValues={setValues} aiDraftRemaining={aiDraftRemaining} aiDraftEnabled={aiDraftEnabled} />

				<CoreInfoSection control={control} errors={errors} />

				<ColorSection control={control} errors={errors} />

				<ArtistSection control={control} errors={errors} />

				<ChoiceSection
					headingId={aiHeadingId}
					heading="프로필 이미지에 AI를 사용했나요?"
					required
					warning="AI를 썼는데 안 썼다고 답하면 프로필이 삭제될 수 있어요."
					name="aiUsed"
					register={register}
					errors={errors}
					choices={[
						{value: "1", title: "네, AI를 사용했습니다"},
						{value: "0", title: "아니오, AI를 사용하지 않았습니다"},
					]}
				/>

				<ChoiceSection
					headingId={visibilityHeadingId}
					heading="공개 여부"
					name="publicMode"
					onValueChange={changePublicMode}
					register={register}
					errors={errors}
					choices={[
						{value: "0", title: "공개", description: "검색과 링크로 누구나 볼 수 있어요."},
						{value: "1", title: "일부 공개", description: "링크를 아는 사람만 볼 수 있어요."},
						{value: "2", title: "비공개", description: "나만 볼 수 있어요."},
					]}
				/>

				<ChoiceSection
					headingId={creatorHeadingId}
					heading="프로필 제작자 이름 공개 여부"
					help={
						/* 같은 탭에서 열면 작성하던 내용이 사라지므로 새 창으로 연다. */
						<>
							소셜 계정으로 가입했다면 사용자 이름이 본명일 수 있어요. 사용자 이름은{" "}
							<Link href="/setting" target="_blank" rel="noreferrer noopener">
								설정
							</Link>
							에서 바꿀 수 있어요.
						</>
					}
					name="creatorVisible"
					register={register}
					errors={errors}
					choices={[
						{value: "1", title: "공개", description: "프로필과 카드, 카카오톡 공유에 내 사용자 이름을 표시해요."},
						{value: "0", title: "비공개", description: "프로필과 카드, 카카오톡 공유에 내 사용자 이름을 표시하지 않아요."},
					]}
				/>

				<ChoiceSection
					headingId={quizAiHeadingId}
					heading="스무고개 AI 사용 여부"
					required
					help={
						isPrivate
							? "비공개 프로필은 스무고개에 쓸 수 없어요."
							: "스무고개 사이트 OC Quiz에서 이 캐릭터를 문제로 낼지 골라 주세요. 허용하면 프로필 글과 이미지를 Google의 AI(Gemini)에 보내요. AI 학습에는 쓰지 않아요."
					}
					name="quizAiAllowed"
					onValueChange={(value) => setLastQuizAiAllowed(value === "1" ? "1" : "0")}
					disabled={isPrivate}
					register={register}
					errors={errors}
					choices={[
						{value: "1", title: "허용", description: "AI가 이 프로필을 보고 참여자의 질문에 답해요."},
						{value: "0", title: "허용 안 함", description: "이 프로필을 스무고개에 쓰지 않아요."},
					]}
				/>

				<div className={styles.root_error}>
					<p className={sectionStyles.error_message}>{errors.root?.message}</p>
				</div>

				<div className={styles.actions}>
					<SubmitButton styleType="attention" disabled={isSubmitting || isPending} style={{flex: 1}}>
						{submitButtonMessage}
					</SubmitButton>

					{editable ? (
						<LinkButton href={backURL} styleType="simple" style={{flex: 1}}>
							취소
						</LinkButton>
					) : null}
				</div>
			</form>
		</>
	);
}
