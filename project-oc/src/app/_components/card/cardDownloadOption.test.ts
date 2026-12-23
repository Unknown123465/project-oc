import {describe, expect, it} from "vitest";
import {parseCardDownloadOption} from "./cardDownloadOption";

describe("저장된 다운로드 옵션 읽기", () => {
	it("저장한 적이 없으면 둘 다 표시여야 한다", () => {
		expect(parseCardDownloadOption(null)).toEqual({artist: true, creator: true});
	});

	it("저장한 선택을 그대로 돌려줘야 한다", () => {
		expect(parseCardDownloadOption('{"artist":false,"creator":true}')).toEqual({artist: false, creator: true});
	});

	it.each(["", "{", "null", "[]", '{"artist":false}', '{"artist":"0","creator":"1"}'] as const)("모양이 다른 값(%s)이면 둘 다 표시여야 한다", (raw) => {
		expect(parseCardDownloadOption(raw)).toEqual({artist: true, creator: true});
	});
});
