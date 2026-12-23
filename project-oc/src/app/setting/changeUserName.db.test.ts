import {afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi} from "vitest";
import {v7 as uuidv7} from "uuid";
import db from "@/prisma/client";
import {uuidToBin} from "@/prisma/uuid";
import {PUBLIC_MODE_PRIVATE, PUBLIC_MODE_PUBLIC} from "@/app/create/r2";
import {characterTag} from "@/app/template/[uuid]/getCharacter";
import {changeUserName} from "./setAccountInfo";

/* 이름을 바꿨을 때 어느 프로필의 캐시를 비우는지 확인한다. 대상은 DB 조회로 정해져 DB는 그대로 쓴다.

   - auth: 테스트마다 로그인 상태를 바꿔 끼운다.
   - updateTag, refresh: 서버 액션 밖에서 부르면 예외를 던진다. updateTag는 호출 인자만 확인한다.
   - mailer, template: setAccountInfo.ts가 이메일 변경 때문에 import한다. 여기서는 쓰지 않는다. */
const mocks = vi.hoisted(() => ({
	auth: vi.fn(),
	updateTag: vi.fn(),
	refresh: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/auth/auth", () => ({auth: mocks.auth}));

/* getCharacter.ts가 같은 모듈의 unstable_cache를 쓰므로 원본을 살리고 두 함수만 바꾼다. */
vi.mock("next/cache", async (importOriginal) => ({
	...(await importOriginal<typeof import("next/cache")>()),
	updateTag: mocks.updateTag,
	refresh: mocks.refresh,
}));

vi.mock("@/mail/mailer", () => ({sendMail: vi.fn()}));
vi.mock("@/mail/template", () => ({renderMailTemplate: vi.fn()}));

const OWNER_NAME = "rename-owner";
const OTHER_NAME = "rename-other";
const NEW_NAME = "rename-new";

const fixture = {
	ownerId: "",
	otherId: "",
};

/** 프로필을 하나 넣고 uuid를 돌려준다. creatorVisible은 1이면 제작자명 공개, 0이면 비공개다. */
async function createCharacter(uploaderId: string, creatorVisible: 0 | 1, publicMode: number = PUBLIC_MODE_PUBLIC): Promise<string> {
	const uuid: string = uuidv7();

	await db.character.create({
		data: {
			charName: "이름변경테스트",
			charImage: "rename-test-0000000000000000000000.webp",
			charProfileLayout: "h",
			charImageFrame: "square",
			charMessage: "이름 변경 테스트",
			charPublicMode: publicMode,
			aiUsed: 0,
			creatorVisible,
			charPublicLink: uuidToBin(uuid),
			charUploaderId: uploaderId,
		},
	});

	return uuid;
}

async function getOwnerName(): Promise<string | null> {
	const owner = await db.user.findUniqueOrThrow({
		where: {
			id: fixture.ownerId,
		},
		select: {
			username: true,
		},
	});

	return owner.username;
}

beforeAll(async () => {
	const [owner, other] = await Promise.all([
		db.user.create({data: {name: OWNER_NAME, username: OWNER_NAME}}),
		db.user.create({data: {name: OTHER_NAME, username: OTHER_NAME}}),
	]);

	fixture.ownerId = owner.id;
	fixture.otherId = other.id;
});

beforeEach(() => {
	mocks.auth.mockResolvedValue({user: {id: fixture.ownerId}});
});

afterEach(async () => {
	vi.restoreAllMocks();
	mocks.auth.mockReset();
	mocks.updateTag.mockReset();
	mocks.refresh.mockReset();

	await db.character.deleteMany({where: {charUploaderId: {in: [fixture.ownerId, fixture.otherId]}}});
	await db.user.update({data: {username: OWNER_NAME}, where: {id: fixture.ownerId}});
});

afterAll(async () => {
	await db.user.deleteMany({where: {id: {in: [fixture.ownerId, fixture.otherId]}}});
	await db.$disconnect();
});

describe("이름 변경 성공", () => {
	it("제작자명을 공개한 본인 프로필만 모두 updateTag()를 호출해야 한다", async () => {
		const visibleUuid: string = await createCharacter(fixture.ownerId, 1);
		/* 본인만 보는 프로필이어도 제작자명을 공개했으면 화면에 이름이 나온다. */
		const visiblePrivateUuid: string = await createCharacter(fixture.ownerId, 1, PUBLIC_MODE_PRIVATE);

		await createCharacter(fixture.ownerId, 0);
		await createCharacter(fixture.otherId, 1);

		const result = await changeUserName({userName: NEW_NAME});

		expect(result).toStrictEqual({success: true, result: NEW_NAME});
		expect(await getOwnerName()).toBe(NEW_NAME);

		const calledTags = mocks.updateTag.mock.calls.map(([tag]) => tag);

		expect(calledTags.toSorted()).toStrictEqual([characterTag(visibleUuid), characterTag(visiblePrivateUuid)].toSorted());
	});

	it("제작자명을 공개한 프로필이 없으면 updateTag()를 호출하지 않아야 한다", async () => {
		await createCharacter(fixture.ownerId, 0);

		const result = await changeUserName({userName: NEW_NAME});

		expect(result.success).toBe(true);
		expect(mocks.updateTag).not.toHaveBeenCalled();
	});
});

describe("이름 변경 실패", () => {
	it("다른 사람이 쓰는 이름이면 이름을 바꾸지 않고 updateTag()도 호출하지 않아야 한다", async () => {
		await createCharacter(fixture.ownerId, 1);

		const result = await changeUserName({userName: OTHER_NAME});

		expect(result.success).toBe(false);
		expect(await getOwnerName()).toBe(OWNER_NAME);
		expect(mocks.updateTag).not.toHaveBeenCalled();
	});

	/* 중복 확인을 통과한 직후 다른 사람이 그 이름을 가져간 상황이다. 확인 결과만 "없음"으로 바꾸고
	   UPDATE는 실제 DB의 유니크 제약에 걸리게 둔다. */
	it("DB에서 이름 변경이 거부되면 updateTag()를 호출하지 않아야 한다", async () => {
		await createCharacter(fixture.ownerId, 1);

		const findUnique = vi.spyOn(db.user, "findUnique").mockResolvedValueOnce(null);
		const update = vi.spyOn(db.user, "update");

		const result = await changeUserName({userName: OTHER_NAME});

		expect(findUnique).toHaveBeenCalledOnce();
		expect(update).toHaveBeenCalledOnce();
		expect(result.success).toBe(false);
		expect(await getOwnerName()).toBe(OWNER_NAME);
		expect(mocks.updateTag).not.toHaveBeenCalled();
	});
});
