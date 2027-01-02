import {cache} from "react";
import {unstable_cache} from "next/cache";
import {auth} from "@/auth/auth";
import db from "@/prisma/client";
import {binToUuid, isUuid, uuidToBin} from "@/prisma/uuid";
import {escapeLike} from "@/prisma/escapeLike";
import {PUBLIC_MODE_PRIVATE, PUBLIC_MODE_PUBLIC} from "@/app/create/r2";
import {toMusicEmbed} from "@/app/create/musicEmbed";
import {charImageURL} from "./r2";
import type {ImageFrame, ProfileLayout, TemplateCharacter} from "@/app/_components/template/CharacterProfile";
import {toProfileFacts} from "@/app/_components/template/ProfileFacts";
import type {MyListItem, MyListQueryFormType} from "@/app/_components/mylist/validator";
import {MAX_KEYWORD_LENGTH, myListQueryForm} from "@/app/_components/mylist/validator";
import {browseQueryForm, type BrowseItem, type BrowseSort} from "@/app/_components/browse/validator";
import {getMyAutoplayMusic} from "@/app/setting/getAccountInfo";

/* 캐시가 들고 있는 건 DB 행이지 이미지 서명이 아니다. 그래서 이 값은 "공개 설정을
   바꾸거나 캐릭터를 지웠을 때 화면에 반영되기까지 걸리는 최대 시간"으로 읽어야 한다.
   공개→비공개 전환이 늦게 먹히는 건 화면이 낡은 정도가 아니라 프라이버시 문제라,
   수정·삭제 기능을 붙일 때 아래 characterTag로 updateTag를 반드시 같이 호출한다. */
const CHARACTER_CACHE_MAX_AGE = 600 as const;

const PROFILE_LAYOUTS: readonly ProfileLayout[] = ["h", "v", "s"];
const IMAGE_FRAME: readonly ImageFrame[] = ["square", "circle"];

/* DB의 charProfileLayout은 CHAR(1)이라 어떤 글자든 들어갈 수 있다. 값이 셋 중
   하나가 아니면 커버가 통째로 안 그려지므로 가로형으로 떨어뜨린다. */
const DEFAULT_PROFILE_LAYOUT: ProfileLayout = "h";
const DEFAULT_IMAGE_FRAME: ImageFrame = "square";

export const MAX_PAGINATION_TILE = 12 as const;

export interface CharacterView extends TemplateCharacter {
	/** 이미지 주소가 만료되지 않는 공개 주소인지. 동적 metadata에서 og:image를 넣을지
	 *  판단하는 데 쓴다. 서명 주소를 og:image에 넣으면 크롤러가 나중에 다시 가져갈 때는
	 *  이미 만료돼 있고, 비공개 이미지가 SNS 쪽 캐시에 남는다. */
	imagePublic: boolean;
	charPublicMode: number;
}

interface GetCharacterSuccessResult<V> {
	success: true;
	result: V;
}

interface GetCharacterFailureResult {
	success: false;
	reason: "invalidUUID" | "invalidQuery" | "notFound" | "forbidden" | "unauthorized" | "notLoggedIn";
}

interface GetCharactersAsMyListFailureResult extends GetCharacterFailureResult {
	redirectQuery?: string;
}

type GetCharacterResult<V> = GetCharacterSuccessResult<V> | GetCharacterFailureResult;

type GetCharactersAsMyListResult<V> = GetCharacterSuccessResult<V> | GetCharactersAsMyListFailureResult;

type GetCharacterAsRows = Exclude<Awaited<ReturnType<ReturnType<typeof cachedCharacterRow>>>, null>;
export type GetCharacterAsRowsResult = Omit<GetCharacterAsRows, "user" | "charUploaderId">;

/** 수정·삭제 시 이 태그로 무효화한다. 문자열을 직접 쓰지 않게 여기서만 만든다. */
export function characterTag(uuid: string): string {
	return `character:${uuid}`;
}

/* Json 컬럼이라 타입이 보장되지 않는다. as string[]로 단언하면 TMI를 비워 둔
   캐릭터(null)가 그대로 통과해 화면에서 .length를 부를 때 터진다. */
function toTmiLines(raw: unknown): string[] {
	return Array.isArray(raw) ? raw.filter((line): line is string => typeof line === "string") : [];
}

function toProfileLayout(raw: string): ProfileLayout {
	return PROFILE_LAYOUTS.find((layout) => layout === raw) ?? DEFAULT_PROFILE_LAYOUT;
}

function toImageFrame(raw: string): ImageFrame {
	return IMAGE_FRAME.find((frame) => frame === raw) ?? DEFAULT_IMAGE_FRAME;
}

/* 제작자가 이름을 공개하지 않은 프로필이면 null이다. 화면에서 숨기기만 하면 이름이 브라우저로는 내려가므로
   서버에서 값 자체를 뺀다. */
function toCreator(creatorVisible: number, user: {username: string | null; name: string | null}): string | null {
	return creatorVisible === 1 ? user.username || user.name || "알 수 없음" : null;
}

async function toMyList(data: Awaited<ReturnType<typeof getCharactersMyListRow>>["rows"][number]): Promise<MyListItem> {
	return {
		uuid: data.charPublicLink,
		charName: data.charName,
		charImage: await charImageURL(data.charPublicMode, data.charUploaderId, data.charImage),
		charColor: data.charColor,
		charProfileLayout: toProfileLayout(data.charProfileLayout),
		charPublicMode: data.charPublicMode,
		likeCount: data._count.characterLikes,
		commentCount: data._count.characterComments,
		charMessage: data.charMessage,
		kakaoDetail: {
			creator: toCreator(data.creatorVisible, data.user),
			facts: toProfileFacts(data).map(({label, value}) => ({label, value})),
			likeCount: data._count.characterLikes,
		},
	};
}

/* 저장할 때 통과한 주소라도 그 사이 임베드 지원이 바뀔 수 있어 읽을 때 다시 본다.
   임베드로 바꿀 수 없는 주소면 테마곡 자체를 접는다. */
function toMusicView(raw: string | null, autoplay: boolean): TemplateCharacter["charMusic"] {
	if (raw === null) {
		return null;
	}

	const embed = toMusicEmbed(raw, autoplay);

	return embed === null ? null : {href: raw, embedSrc: embed.src, height: embed.height};
}

/* 태그에 uuid가 들어가야 캐릭터 한 명만 골라 무효화할 수 있어, 캐시를 uuid마다
   만든다(Next 문서의 unstable_cache 예제도 같은 모양이다). 인자를 받지 않는 대신
   uuid를 클로저로 잡으므로 keyParts에 uuid를 반드시 넣어야 한다. 빠뜨리면 모든
   캐릭터가 같은 키를 공유해 남의 프로필이 나간다.

   쿠키·헤더는 이 안에서 읽을 수 없다(Next 문서 명시). 그래서 여기서는 공개 여부를
   판단하지 않고, 판단에 필요한 charPublicMode와 charUploaderId를 같이 꺼내 온다.

   include가 아니라 select인 이유가 하나 더 있다 - unstable_cache는 콜백 결과를
   JSON으로 직렬화해 저장한다. include로 전체 컬럼을 가져오면 charId(BigInt)가
   따라오는데 JSON.stringify는 BigInt를 못 다뤄 "Do not know how to serialize a
   BigInt"로 요청 자체가 죽는다. 화면에 안 쓰는 charId를 select에서 아예 빼면
   해결된다(createdAt 같은 나머지 미사용 컬럼도 같이 줄어든다). */
function cachedCharacterRow(uuid: string) {
	return unstable_cache(
		async () => {
			return await db.character.findUnique({
				where: {
					charPublicLink: uuidToBin(uuid),
				},
				select: {
					charName: true,
					charMessage: true,
					charProfileLayout: true,
					charImageFrame: true,
					charImage: true,
					charColor: true,
					charKind: true,
					charAge: true,
					charBirthday: true,
					charHeight: true,
					charMbti: true,
					charBirthplace: true,
					charLike: true,
					charHate: true,
					charPersonality: true,
					charTmi: true,
					charMusic: true,
					charArtist: true,
					aiUsed: true,
					creatorVisible: true,
					quizAiAllowed: true,
					charPublicMode: true,
					charUploaderId: true,
					user: {
						select: {
							username: true,
							name: true,
						},
					},
				},
			});
		},
		["template-character", uuid],
		{revalidate: CHARACTER_CACHE_MAX_AGE, tags: [characterTag(uuid)]}
	);
}

async function getCharactersMyListRow(userId: string, {keyword, sort, public_mode}: MyListQueryFormType) {
	const where: Record<string, unknown> = {
		charUploaderId: userId,
	};

	if (keyword) {
		const escapedKeyword: string = escapeLike(keyword);

		where.OR = [
			{
				charName: {
					contains: escapedKeyword,
				},
			},
			{
				charMessage: {
					contains: escapedKeyword,
				},
			},
		];
	}

	if (public_mode === "public") {
		where.charPublicMode = 0;
	} else if (public_mode === "link") {
		where.charPublicMode = 1;
	} else if (public_mode === "private") {
		where.charPublicMode = 2;
	}

	const orderBy: Record<string, "asc" | "desc" | Record<string, "asc" | "desc">>[] = [];

	if (sort === "latest") {
		orderBy.push({createdAt: "desc"}, {charId: "desc"});
	} else if (sort === "oldest") {
		orderBy.push({createdAt: "asc"}, {charId: "asc"});
	} else if (sort === "name") {
		orderBy.push({charName: "asc"}, {charId: "asc"});
	} else {
		orderBy.push({characterLikes: {_count: "desc"}}, {charId: "desc"});
	}

	const [rows, count] = await Promise.all([
		db.character.findMany({
			where,
			select: {
				charPublicLink: true,
				charName: true,
				charImage: true,
				charColor: true,
				charProfileLayout: true,
				charPublicMode: true,
				charUploaderId: true,
				charMessage: true,
				charKind: true,
				charAge: true,
				charBirthday: true,
				charHeight: true,
				charMbti: true,
				charBirthplace: true,
				creatorVisible: true,
				user: {
					select: {
						username: true,
						name: true,
					},
				},
				_count: {
					select: {
						characterLikes: true,
						characterComments: {
							where: {
								deletedAt: null,
							},
						},
					},
				},
			},
			orderBy,
		}),
		db.character.count({
			where: {
				charUploaderId: userId,
			},
		}),
	]);

	return {
		rows: rows.map((row) => ({
			...row,
			charPublicLink: binToUuid(row.charPublicLink),
		})),
		count,
	};
}

/* 한 요청 안에서 generateMetadata와 페이지가 각각 부르므로 react의 cache로 묶는다.
   여기서 캐릭터를 못 찾은 것과 볼 권한이 없는 것을 모두 success를 false로 하고 reason에 실패 사유를 돌려준다. */
export const getCharacter = cache(async (uuid: string): Promise<GetCharacterResult<CharacterView>> => {
	/* uuidToBin은 형식이 틀리면 예외를 던진다. 주소창에서 온 값이라 손으로 고친 링크는
	   장애가 아니라 없는 페이지다. */
	if (!isUuid(uuid)) {
		return {
			success: false,
			reason: "invalidUUID",
		};
	}

	const character = await cachedCharacterRow(uuid)();

	if (character === null) {
		return {
			success: false,
			reason: "notFound",
		};
	}

	const authInfo = await auth();

	/* 비공개(2)는 올린 사람만 본다. 이 확인이 캐시 밖에 있어야 하는 이유는, 캐시가
	   uuid로만 갈려 보는 사람이 누구인지와 무관하기 때문이다. 안에서 판단하면 주인이
	   채워 놓은 항목이 남에게 그대로 나간다. */
	if (character.charPublicMode === PUBLIC_MODE_PRIVATE) {
		if (authInfo?.user?.id !== character.charUploaderId) {
			return {
				success: false,
				reason: authInfo?.user?.id ? "forbidden" : "unauthorized",
			};
		}
	}

	const autoplayMusic: boolean = await getMyAutoplayMusic();

	const imagePublic: boolean = character.charPublicMode === PUBLIC_MODE_PUBLIC;

	return {
		success: true,
		result: {
			charName: character.charName,
			charMessage: character.charMessage,
			charProfileLayout: toProfileLayout(character.charProfileLayout),
			charImageFrame: toImageFrame(character.charImageFrame),
			charImage: await charImageURL(character.charPublicMode, character.charUploaderId, character.charImage),
			charColor: character.charColor,
			charKind: character.charKind,
			charAge: character.charAge,
			charBirthday: character.charBirthday,
			charHeight: character.charHeight,
			charMbti: character.charMbti,
			charBirthplace: character.charBirthplace,
			charLike: character.charLike,
			charHate: character.charHate,
			charPersonality: character.charPersonality,
			charTmi: toTmiLines(character.charTmi),
			charMusic: toMusicView(character.charMusic, autoplayMusic),
			aiUsed: character.aiUsed === 1,
			imagePublic,
			charArtist: character.charArtist,
			creator: toCreator(character.creatorVisible, character.user),
			charPublicMode: character.charPublicMode,
			isOwner: character.charUploaderId === authInfo?.user?.id,
		},
	};
});

export const getCharacterAsRows = cache(async (uuid: string): Promise<GetCharacterResult<GetCharacterAsRowsResult>> => {
	if (!isUuid(uuid)) {
		return {
			success: false,
			reason: "invalidUUID",
		};
	}

	const authInfo = await auth();

	if (authInfo === null) {
		return {
			success: false,
			reason: "notLoggedIn",
		};
	}

	const character = await cachedCharacterRow(uuid)();

	if (character === null) {
		return {
			success: false,
			reason: "notFound",
		};
	} else if (character.charUploaderId !== authInfo.user?.id) {
		return {
			success: false,
			reason: authInfo.user?.id ? "forbidden" : "unauthorized",
		};
	}

	return {
		success: true,
		result: {
			charName: character.charName,
			charImage: await charImageURL(character.charPublicMode, character.charUploaderId, character.charImage),
			charProfileLayout: character.charProfileLayout,
			charImageFrame: character.charImageFrame,
			charMessage: character.charMessage,
			charLike: character.charLike,
			charHate: character.charHate,
			charPersonality: character.charPersonality,
			charTmi: character.charTmi,
			charKind: character.charKind,
			charAge: character.charAge,
			charBirthday: character.charBirthday,
			charHeight: character.charHeight,
			charBirthplace: character.charBirthplace,
			charMbti: character.charMbti,
			charMusic: character.charMusic,
			charColor: character.charColor,
			charArtist: character.charArtist,
			aiUsed: character.aiUsed,
			creatorVisible: character.creatorVisible,
			quizAiAllowed: character.quizAiAllowed,
			charPublicMode: character.charPublicMode,
		},
	};
});

export const getCharactersAsMyList = cache(
	async (queryData: Record<string, string | string[] | undefined>): Promise<GetCharactersAsMyListResult<{characters: MyListItem[]; count: number; allCount: number}>> => {
		const authInfo = await auth();

		if (authInfo === null || !authInfo.user?.id) {
			return {
				success: false,
				reason: "notLoggedIn",
			};
		}

		const userId: string = authInfo.user.id;

		const check = myListQueryForm.safeParse(queryData);

		if (!check.success) {
			const wrongKeys = new Set(check.error.issues.flatMap(({path}) => path));
			const params: URLSearchParams = new URLSearchParams();

			params.set("page", wrongKeys.has("page") || queryData.page === null || queryData.page === undefined ? "1" : queryData.page.toString());

			if (typeof queryData.keyword === "string") {
				const keyword: string = queryData.keyword;

				params.set("keyword", wrongKeys.has("keyword") ? keyword.substring(0, MAX_KEYWORD_LENGTH) : keyword);
			}

			if (typeof queryData.sort === "string") {
				params.set("sort", wrongKeys.has("sort") ? "latest" : queryData.sort);
			}

			if (typeof queryData.public_mode === "string") {
				params.set("public_mode", wrongKeys.has("public_mode") ? "all" : queryData.public_mode);
			}

			return {
				success: false,
				reason: "invalidQuery",
				redirectQuery: "?" + params.toString(),
			};
		}

		const query = check.data;

		const {rows, count} = await getCharactersMyListRow(userId, query);

		const correctPage: number = Math.max(Math.ceil(rows.length / MAX_PAGINATION_TILE), 1);

		if (query.page > correctPage) {
			const queryArray: string[][] = Object.entries(query).flatMap(([key, value]) => (value === null || value === undefined ? [] : [[key, value.toString()]]));

			const params: URLSearchParams = new URLSearchParams(queryArray);

			params.set("page", correctPage.toString());

			return {
				success: false,
				reason: "notFound",
				redirectQuery: "?" + params.toString(),
			};
		}

		const pageTile: number = query.page * MAX_PAGINATION_TILE - MAX_PAGINATION_TILE;
		const characters = await Promise.all(rows.slice(pageTile, pageTile + MAX_PAGINATION_TILE).map(toMyList));

		return {
			success: true,
			result: {
				characters,
				count: rows.length,
				allCount: count,
			},
		};
	}
);

interface GetBrowseCharactersSuccess {
	success: true;
	result: {
		characters: BrowseItem[];
		/** 검색 조건에 맞는 공개 프로필 수. */
		count: number;
		page: number;
		keyword: string;
		sort: BrowseSort;
	};
}

interface GetBrowseCharactersFailure {
	success: false;
	/** 쿼리를 고친 주소. 페이지는 이 값으로 redirect한다. */
	redirectQuery: string;
}

type GetBrowseCharactersResult = GetBrowseCharactersSuccess | GetBrowseCharactersFailure;

function toRedirectQuery(page: number, keyword: string | null | undefined, sort: BrowseSort | null): string {
	const params: URLSearchParams = new URLSearchParams();

	if (keyword) {
		params.set("keyword", keyword);
	}

	if (sort !== null) {
		params.set("sort", sort);
	}

	params.set("page", page.toString());

	return "?" + params.toString();
}

/* /mylist는 한 사람이 만든 프로필(최대 30개)만 보여서 전부 가져와 잘랐지만, 둘러보기는
   공개 프로필 전체라 개수에 상한이 없다. 그래서 DB에서 그 페이지 몫(12개)만 가져온다.
   최신순이고 검색어가 없으면 idx_public_mode_created 인덱스를 그대로 탄다. 좋아요순은 공개 프로필마다
   좋아요를 세서 정렬하므로 프로필이 늘면 느려진다 - 그때는 기본값으로 쓰지 않는다(PROJECT_STATUS 43번). */
export const getBrowseCharacters = cache(async (queryData: Record<string, string | string[] | undefined>): Promise<GetBrowseCharactersResult> => {
	const check = browseQueryForm.safeParse(queryData);

	if (!check.success) {
		const {keyword, sort} = queryData;

		/* 틀린 정렬 값은 버리고 기본값(최신순)으로 보게 한다. 맞는 값이면 그대로 둔다. */
		const validSort: BrowseSort | null = sort === "latest" || sort === "like" ? sort : null;

		return {
			success: false,
			redirectQuery: toRedirectQuery(1, typeof keyword === "string" ? keyword.substring(0, MAX_KEYWORD_LENGTH) : null, validSort),
		};
	}

	const {page, keyword, sort} = check.data;

	const escapedKeyword: string | null = keyword ? escapeLike(keyword) : null;

	const where: Record<string, unknown> = {
		charPublicMode: PUBLIC_MODE_PUBLIC,
	};

	if (escapedKeyword !== null) {
		where.OR = [
			{
				charName: {contains: escapedKeyword},
			},
			{
				charMessage: {
					contains: escapedKeyword,
				},
			},
		];
	}

	const orderBy: Record<string, unknown>[] = [];

	if (sort === "like") {
		orderBy.push(
			{
				characterLikes: {
					_count: "desc",
				},
			},
			{
				charId: "desc",
			}
		);
	} else {
		orderBy.push(
			{
				createdAt: "desc",
			},
			{
				charId: "desc",
			}
		);
	}

	const [rows, count] = await Promise.all([
		db.character.findMany({
			where,
			select: {
				charPublicLink: true,
				charName: true,
				charImage: true,
				charColor: true,
				charProfileLayout: true,
				charUploaderId: true,
				charMessage: true,
				charKind: true,
				charAge: true,
				charBirthday: true,
				charHeight: true,
				charMbti: true,
				charBirthplace: true,
				creatorVisible: true,
				user: {
					select: {
						username: true,
						name: true,
					},
				},
				_count: {
					select: {
						characterLikes: true,
						characterComments: {
							where: {
								deletedAt: null,
							},
						},
					},
				},
			},
			/* 같은 초에 만든 프로필은 createdAt이 같아(DATETIME(0)), 좋아요 수가 같은 프로필도 많아 페이지를 넘길 때
			   순서가 섞일 수 있다. charId로 한 번 더 정렬한다. 좋아요순은 /mylist와 같은 방식이다. */
			orderBy,
			skip: (page - 1) * MAX_PAGINATION_TILE,
			take: MAX_PAGINATION_TILE,
		}),
		db.character.count({
			where,
		}),
	]);

	const lastPage: number = Math.max(Math.ceil(count / MAX_PAGINATION_TILE), 1);

	if (page > lastPage) {
		return {
			success: false,
			redirectQuery: toRedirectQuery(lastPage, keyword, sort),
		};
	}

	const characters: BrowseItem[] = await Promise.all(
		rows.map(async (row) => ({
			uuid: binToUuid(row.charPublicLink),
			charName: row.charName,
			charImage: await charImageURL(PUBLIC_MODE_PUBLIC, row.charUploaderId, row.charImage),
			charColor: row.charColor,
			charProfileLayout: toProfileLayout(row.charProfileLayout),
			likeCount: row._count.characterLikes,
			commentCount: row._count.characterComments,
			charMessage: row.charMessage,
			kakaoDetail: {
				creator: toCreator(row.creatorVisible, row.user),
				facts: toProfileFacts(row).map(({label, value}) => ({label, value})),
				likeCount: row._count.characterLikes,
			},
		}))
	);

	return {
		success: true,
		result: {
			characters,
			count,
			page,
			keyword: keyword ?? "",
			sort,
		},
	};
});
