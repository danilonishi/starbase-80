import {
	buildHomepage,
	createDefaultHomepageSettings,
	getIdentifiedBaseCategories,
	HomepageValidationError,
	normalizeHomepageSettings,
} from "../../src/shared/homepage";
import { IServiceCategory } from "../../src/shared/types";

const baseCategories: IServiceCategory[] = [
	{
		category: "Tools",
		services: [
			{ name: "One", uri: "https://one.example.com" },
			{ name: "Two", uri: "https://two.example.com" },
		],
	},
	{
		category: "Media",
		services: [{ name: "Player", uri: "https://player.example.com" }],
	},
];

describe("Personal homepage settings", () => {
	test("preserves defaults while applying per-user order, hidden links, and custom entries", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const defaults = getIdentifiedBaseCategories(baseCategories);
		const tools = defaults.find(category => category.category === "Tools");
		if (!tools) throw new Error("Tools category fixture was not created.");

		const customCategoryId = "custom-category-123e4567-e89b-12d3-a456-426614174000";
		const customServiceId = "custom-service-123e4567-e89b-12d3-a456-426614174001";
		const customCategoryServiceId = "custom-service-123e4567-e89b-12d3-a456-426614174002";
		settings.categoryOrder.reverse();
		settings.hiddenDefaultServiceIds.push(tools.services[0].id);
		settings.customCategories.push({ id: customCategoryId, category: "Personal" });
		settings.customServices[tools.id] = [
			{ id: customServiceId, name: "Private link", uri: "https://private.example.com" },
		];
		settings.customServices[customCategoryId] = [
			{ id: customCategoryServiceId, name: "Personal link", uri: "https://personal.example.com" },
		];
		settings.hiddenCustomServiceIds.push(customServiceId);
		settings.serviceOrder[tools.id].reverse();
		settings.serviceOrder[tools.id].push(customServiceId);
		settings.serviceOrder[customCategoryId] = [customCategoryServiceId];
		settings.categoryOrder.push(customCategoryId);

		const homepage = buildHomepage(normalizeHomepageSettings(settings, baseCategories, true), baseCategories);

		expect(homepage.map(category => category.category)).toEqual(["Media", "Tools", "Personal"]);
		expect(homepage[1].services.map(service => service.name)).toEqual(["Two", "One", "Private link"]);
		expect(homepage[1].services[1].hidden).toBe(true);
		expect(homepage[1].services[2].hidden).toBe(true);
		expect(homepage[2].isDefault).toBe(false);
	});

	test("uses Homelab as the default title and normalizes per-user titles", () => {
		const defaults = createDefaultHomepageSettings(baseCategories);
		const legacySettings = Object.fromEntries(Object.entries(defaults).filter(([key]) => key !== "pageTitle"));

		expect(defaults.pageTitle).toBe("Homelab");
		expect(normalizeHomepageSettings(legacySettings, baseCategories).pageTitle).toBe("Homelab");
		expect(normalizeHomepageSettings({ ...defaults, pageTitle: "  My Dashboard  " }, baseCategories).pageTitle).toBe(
			"My Dashboard"
		);
		expect(() => normalizeHomepageSettings({ ...defaults, pageTitle: "   " }, baseCategories, true)).toThrow(
			HomepageValidationError
		);
	});

	test("normalizes layout and link-opening preferences with current-tab defaults", () => {
		const defaults = createDefaultHomepageSettings(baseCategories);
		const legacySettings = Object.fromEntries(
			Object.entries(defaults).filter(
				([key]) =>
					![
						"websiteWidth",
						"linkGapHorizontal",
						"linkGapVertical",
						"linkCardMinWidth",
						"categoryGap",
						"openLinksInNewWindow",
					].includes(key)
			)
		);
		const legacyNormalized = normalizeHomepageSettings(legacySettings, baseCategories);
		expect(legacyNormalized.websiteWidth).toBe("fixed");
		expect(legacyNormalized.linkGapHorizontal).toBe(8);
		expect(legacyNormalized.linkGapVertical).toBe(16);
		expect(legacyNormalized.linkCardMinWidth).toBe(288);
		expect(legacyNormalized.categoryGap).toBe(48);
		expect(legacyNormalized.openLinksInNewWindow).toBe(false);

		const configured = normalizeHomepageSettings(
			{
				...defaults,
				websiteWidth: "full",
				linkGapHorizontal: 24,
				linkGapVertical: 32,
				linkCardMinWidth: 224,
				categoryGap: 64,
				openLinksInNewWindow: true,
			},
			baseCategories,
			true
		);
		expect(configured.websiteWidth).toBe("full");
		expect(configured.linkGapHorizontal).toBe(24);
		expect(configured.linkGapVertical).toBe(32);
		expect(configured.linkCardMinWidth).toBe(224);
		expect(configured.categoryGap).toBe(64);
		expect(buildHomepage(configured, baseCategories)[0].services[0].newWindow).toBe(true);
		expect(() => normalizeHomepageSettings({ ...defaults, linkGapHorizontal: 49 }, baseCategories, true)).toThrow(
			HomepageValidationError
		);
		expect(() => normalizeHomepageSettings({ ...defaults, linkCardMinWidth: 159 }, baseCategories, true)).toThrow(
			HomepageValidationError
		);
	});

	test("hides the named default categories unless a user has saved visibility choices", () => {
		const categories: IServiceCategory[] = [
			{ category: "Shortcuts", services: [] },
			{ category: "Management", services: [] },
			{ category: "Content", services: [] },
			{ category: "Other", services: [] },
		];
		const defaults = createDefaultHomepageSettings(categories);
		const expectedHiddenIds = getIdentifiedBaseCategories(categories)
			.filter(category => ["Shortcuts", "Management", "Content"].includes(category.category))
			.map(category => category.id);
		const legacySettings = Object.fromEntries(
			Object.entries(defaults).filter(([key]) => key !== "hiddenCategoryIds")
		);

		expect(defaults.hiddenCategoryIds).toEqual(expectedHiddenIds);
		expect(normalizeHomepageSettings(legacySettings, categories).hiddenCategoryIds).toEqual(expectedHiddenIds);
		expect(normalizeHomepageSettings({ ...defaults, hiddenCategoryIds: [] }, categories).hiddenCategoryIds).toEqual(
			[]
		);
	});

	test("adds new base categories and links without losing saved preferences", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const nextBase = [
			...baseCategories,
			{ category: "New", services: [{ name: "New default", uri: "https://new.example.com" }] },
		];

		const normalized = normalizeHomepageSettings(settings, nextBase);
		const homepage = buildHomepage(normalized, nextBase);

		expect(homepage.map(category => category.category)).toEqual(["Tools", "Media", "New"]);
		expect(normalized.categoryOrder).toEqual(homepage.map(category => category.id));
		expect(homepage[2].services[0].name).toBe("New default");
	});

	test("hides whole categories without removing their links", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const tools = getIdentifiedBaseCategories(baseCategories).find(category => category.category === "Tools");
		if (!tools) throw new Error("Tools category fixture was not created.");
		const customCategoryId = "custom-category-123e4567-e89b-12d3-a456-426614174000";
		settings.customCategories.push({ id: customCategoryId, category: "Personal" });
		settings.categoryOrder.push(customCategoryId);
		settings.serviceOrder[customCategoryId] = [];
		settings.customServices[customCategoryId] = [];
		settings.hiddenCategoryIds.push(tools.id, customCategoryId);

		const normalized = normalizeHomepageSettings(settings, baseCategories, true);
		const homepage = buildHomepage(normalized, baseCategories);

		expect(normalized.hiddenCategoryIds).toEqual([tools.id, customCategoryId]);
		expect(homepage.find(category => category.id === tools.id)?.hiddenByUser).toBe(true);
		expect(homepage.find(category => category.id === tools.id)?.services.map(service => service.name)).toEqual([
			"One",
			"Two",
		]);
		expect(homepage.find(category => category.id === customCategoryId)?.hiddenByUser).toBe(true);
	});

	test("defaults category hiding to empty for older saved settings", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const legacySettings = Object.fromEntries(
			Object.entries(settings).filter(([key]) => key !== "hiddenCategoryIds" && key !== "hiddenCustomServiceIds")
		);

		expect(normalizeHomepageSettings(legacySettings, baseCategories).hiddenCategoryIds).toEqual([]);
		expect(normalizeHomepageSettings(legacySettings, baseCategories).hiddenCustomServiceIds).toEqual([]);
	});

	test("rejects unknown hidden category ids in updates", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		settings.hiddenCategoryIds.push("unknown-category");

		expect(() => normalizeHomepageSettings(settings, baseCategories, true)).toThrow(HomepageValidationError);
		expect(normalizeHomepageSettings(settings, baseCategories).hiddenCategoryIds).toEqual([]);
	});

	test("rejects hidden custom-link ids that do not belong to a saved link", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const customCategoryId = "custom-category-123e4567-e89b-12d3-a456-426614174000";
		settings.customCategories.push({ id: customCategoryId, category: "Personal" });
		settings.customServices[customCategoryId] = [
			{
				id: "custom-service-123e4567-e89b-12d3-a456-426614174001",
				name: "Personal link",
				uri: "https://personal.example.com",
			},
		];
		settings.serviceOrder[customCategoryId] = [settings.customServices[customCategoryId][0].id];
		settings.categoryOrder.push(customCategoryId);
		settings.hiddenCustomServiceIds.push("unknown-custom-service");

		expect(() => normalizeHomepageSettings(settings, baseCategories, true)).toThrow(HomepageValidationError);
		expect(normalizeHomepageSettings(settings, baseCategories).hiddenCustomServiceIds).toEqual([]);
	});

	test("moves default links between default and custom categories", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const defaults = getIdentifiedBaseCategories(baseCategories);
		const tools = defaults.find(category => category.category === "Tools");
		const media = defaults.find(category => category.category === "Media");
		if (!tools || !media) throw new Error("Fixture categories were not created.");
		const personalId = "custom-category-123e4567-e89b-12d3-a456-426614174000";
		settings.customCategories.push({ id: personalId, category: "Personal" });
		settings.categoryOrder.push(personalId);
		settings.serviceOrder[personalId] = [];

		const movedToMedia = tools.services[0].id;
		const movedToPersonal = tools.services[1].id;
		settings.defaultServiceCategories[movedToMedia] = media.id;
		settings.defaultServiceCategories[movedToPersonal] = personalId;
		settings.serviceOrder[tools.id] = [];
		settings.serviceOrder[media.id].push(movedToMedia);
		settings.serviceOrder[personalId].push(movedToPersonal);

		const homepage = buildHomepage(normalizeHomepageSettings(settings, baseCategories, true), baseCategories);

		expect(homepage.find(category => category.id === tools.id)?.services).toHaveLength(0);
		expect(homepage.find(category => category.id === media.id)?.services.map(service => service.name)).toEqual([
			"Player",
			"One",
		]);
		expect(homepage.find(category => category.id === personalId)?.services.map(service => service.name)).toEqual([
			"Two",
		]);
	});

	test("rejects default link category overrides for unknown links or categories", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		settings.defaultServiceCategories["unknown-service"] = settings.categoryOrder[0];
		expect(() => normalizeHomepageSettings(settings, baseCategories, true)).toThrow(HomepageValidationError);

		delete settings.defaultServiceCategories["unknown-service"];
		const defaultServiceId = getIdentifiedBaseCategories(baseCategories)[0].services[0].id;
		settings.defaultServiceCategories[defaultServiceId] = "unknown-category";
		expect(() => normalizeHomepageSettings(settings, baseCategories, true)).toThrow(HomepageValidationError);
	});

	test("rejects unsafe link URLs and unknown default ids in updates", () => {
		const settings = createDefaultHomepageSettings(baseCategories);
		const customCategoryId = "custom-category-123e4567-e89b-12d3-a456-426614174000";
		settings.customCategories.push({ id: customCategoryId, category: "Personal" });
		settings.customServices[customCategoryId] = [
			{
				id: "custom-service-123e4567-e89b-12d3-a456-426614174001",
				name: "Unsafe",
				uri: "javascript:alert(1)",
			},
		];

		expect(() => normalizeHomepageSettings(settings, baseCategories, true)).toThrow(HomepageValidationError);

		settings.customServices[customCategoryId][0].uri = "https://safe.example.com";
		settings.hiddenDefaultServiceIds.push("unknown-default-service");
		expect(() => normalizeHomepageSettings(settings, baseCategories, true)).toThrow(HomepageValidationError);
		expect(normalizeHomepageSettings(settings, baseCategories).hiddenDefaultServiceIds).toEqual([]);
	});
});
