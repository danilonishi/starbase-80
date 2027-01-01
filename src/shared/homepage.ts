import { createHash } from "crypto";
import userServicesOld from "../config.json";
import userServices from "../config/config.json";
import { PAGETITLE } from "../variables";
import { IService, IServiceCategory } from "./types";

const defaultHiddenCategoryNames = new Set(["Shortcuts", "Management", "Content"]);

export interface IHomepageService extends IService {
	id: string;
	isDefault: boolean;
	defaultHidden?: boolean;
	baseCategoryId?: string;
}

export interface IHomepageCategory extends IServiceCategory {
	id: string;
	isDefault: boolean;
	services: IHomepageService[];
}

export interface ICustomService extends IService {
	id: string;
}

export interface ICustomCategory {
	id: string;
	category: string;
}

export interface IUserHomepageSettings {
	pageTitle: string;
	websiteWidth: "fixed" | "full";
	linkGapHorizontal: number;
	linkGapVertical: number;
	linkCardMinWidth: number;
	categoryGap: number;
	openLinksInNewWindow: boolean;
	categoryOrder: string[];
	serviceOrder: Record<string, string[]>;
	defaultServiceCategories: Record<string, string>;
	hiddenCategoryIds: string[];
	hiddenDefaultServiceIds: string[];
	hiddenCustomServiceIds: string[];
	customCategories: ICustomCategory[];
	customServices: Record<string, ICustomService[]>;
}

export class HomepageValidationError extends Error {}

export function getBaseCategories(): IServiceCategory[] {
	return (userServicesOld.length === 0 ? userServices : userServicesOld) as IServiceCategory[];
}

export function getIdentifiedBaseCategories(baseCategories = getBaseCategories()): IHomepageCategory[] {
	const categoryOccurrences = new Map<string, number>();

	return baseCategories.map(category => {
		const categoryOccurrence = categoryOccurrences.get(category.category) ?? 0;
		categoryOccurrences.set(category.category, categoryOccurrence + 1);
		const categoryId = stableId("default-category", [category.category, String(categoryOccurrence)]);
		const serviceOccurrences = new Map<string, number>();
		const services = category.services.map(service => {
			const serviceKey = service.name;
			const serviceOccurrence = serviceOccurrences.get(serviceKey) ?? 0;
			serviceOccurrences.set(serviceKey, serviceOccurrence + 1);

			return {
				...service,
				id: stableId("default-service", [categoryId, serviceKey, String(serviceOccurrence)]),
				isDefault: true,
			};
		});

		return { ...category, id: categoryId, isDefault: true, services };
	});
}

export function createDefaultHomepageSettings(baseCategories = getBaseCategories()): IUserHomepageSettings {
	const categories = getIdentifiedBaseCategories(baseCategories);

	return {
		pageTitle: PAGETITLE,
		websiteWidth: "fixed",
		linkGapHorizontal: 8,
		linkGapVertical: 16,
		linkCardMinWidth: 288,
		categoryGap: 48,
		openLinksInNewWindow: false,
		categoryOrder: categories.map(category => category.id),
		serviceOrder: Object.fromEntries(
			categories.map(category => [category.id, category.services.map(service => service.id)])
		),
		defaultServiceCategories: {},
		hiddenCategoryIds: getDefaultHiddenCategoryIds(categories),
		hiddenDefaultServiceIds: [],
		hiddenCustomServiceIds: [],
		customCategories: [],
		customServices: {},
	};
}

export function normalizeHomepageSettings(
	value: unknown,
	baseCategories = getBaseCategories(),
	strict = false
): IUserHomepageSettings {
	if (value === null || typeof value === "undefined") {
		return createDefaultHomepageSettings(baseCategories);
	}

	if (!isRecord(value)) {
		throw new HomepageValidationError("Homepage settings must be an object.");
	}

	const base = getIdentifiedBaseCategories(baseCategories);
	const baseCategoryIds = new Set(base.map(category => category.id));
	const defaultHiddenCategoryIds = getDefaultHiddenCategoryIds(base);
	const defaultServiceIds = new Set(base.flatMap(category => category.services.map(service => service.id)));
	const customCategories = parseCustomCategories(value.customCategories, baseCategoryIds);
	const categoryIds = new Set([...baseCategoryIds, ...customCategories.map(category => category.id)]);
	const customServices = parseCustomServices(value.customServices, categoryIds, defaultServiceIds, strict);
	const pageTitle =
		typeof value.pageTitle === "undefined" ? PAGETITLE : parseString(value.pageTitle, "page title", 80);
	const websiteWidth = parseWebsiteWidth(value.websiteWidth);
	const linkGapHorizontal = parseIntegerSetting(value.linkGapHorizontal, "horizontal link spacing", 8, 0, 48);
	const linkGapVertical = parseIntegerSetting(value.linkGapVertical, "vertical link spacing", 16, 0, 48);
	const linkCardMinWidth = parseIntegerSetting(value.linkCardMinWidth, "link box minimum width", 288, 160, 512);
	const categoryGap = parseIntegerSetting(value.categoryGap, "category spacing", 48, 0, 96);
	const openLinksInNewWindow = parseBoolean(value.openLinksInNewWindow, "openLinksInNewWindow");
	const defaultServiceCategories = parseDefaultServiceCategories(
		value.defaultServiceCategories,
		defaultServiceIds,
		categoryIds,
		strict
	);
	const categoryOrder = parseIdArray(value.categoryOrder, "categoryOrder", categoryIds, strict);
	const hiddenCategoryIds =
		typeof value.hiddenCategoryIds === "undefined"
			? defaultHiddenCategoryIds
			: parseIdArray(value.hiddenCategoryIds, "hiddenCategoryIds", categoryIds, strict);
	const hiddenDefaultServiceIds = parseIdArray(
		value.hiddenDefaultServiceIds,
		"hiddenDefaultServiceIds",
		defaultServiceIds,
		strict
	);
	const customServiceIds = new Set(
		Object.values(customServices).flatMap(services => services.map(service => service.id))
	);
	const hiddenCustomServiceIds =
		typeof value.hiddenCustomServiceIds === "undefined"
			? []
			: parseIdArray(value.hiddenCustomServiceIds, "hiddenCustomServiceIds", customServiceIds, strict);
	const serviceOrder = parseServiceOrder(
		value.serviceOrder,
		categoryIds,
		base,
		customCategories,
		customServices,
		defaultServiceCategories,
		strict
	);

	for (const category of [...base, ...customCategories]) {
		if (!categoryOrder.includes(category.id)) {
			categoryOrder.push(category.id);
		}
	}

	return {
		pageTitle,
		websiteWidth,
		linkGapHorizontal,
		linkGapVertical,
		linkCardMinWidth,
		categoryGap,
		openLinksInNewWindow,
		categoryOrder,
		serviceOrder,
		defaultServiceCategories,
		hiddenCategoryIds,
		hiddenDefaultServiceIds,
		hiddenCustomServiceIds,
		customCategories,
		customServices,
	};
}

function getDefaultHiddenCategoryIds(categories: IHomepageCategory[]): string[] {
	return categories.filter(category => defaultHiddenCategoryNames.has(category.category)).map(category => category.id);
}

export function buildHomepage(
	settings: IUserHomepageSettings,
	baseCategories = getBaseCategories()
): IHomepageCategory[] {
	const defaults = getIdentifiedBaseCategories(baseCategories);
	const hiddenCategoryIds = new Set(settings.hiddenCategoryIds);
	const hiddenIds = new Set(settings.hiddenDefaultServiceIds);
	const hiddenCustomIds = new Set(settings.hiddenCustomServiceIds);
	const categories = defaults.map(category => ({
		...category,
		hiddenByUser: hiddenCategoryIds.has(category.id),
		services: [] as IHomepageService[],
	}));
	for (const category of settings.customCategories) {
		categories.push({
			id: category.id,
			isDefault: false,
			category: category.category,
			hiddenByUser: hiddenCategoryIds.has(category.id),
			services: [],
		});
	}
	const categoriesById = new Map(categories.map(category => [category.id, category]));

	for (const baseCategory of defaults) {
		for (const service of baseCategory.services) {
			const categoryId = settings.defaultServiceCategories[service.id] ?? baseCategory.id;
			const category = categoriesById.get(categoryId);
			if (!category) {
				throw new HomepageValidationError("A default link references an unknown category.");
			}
			category.services.push({
				...service,
				baseCategoryId: baseCategory.id,
				defaultHidden: service.hidden === true,
				hidden: service.hidden === true || hiddenIds.has(service.id),
				newWindow: settings.openLinksInNewWindow,
			});
		}
	}

	for (const category of categories) {
		category.services.push(
			...(settings.customServices[category.id] ?? []).map(service => ({
				...service,
				isDefault: false,
				defaultHidden: false,
				hidden: hiddenCustomIds.has(service.id),
				newWindow: settings.openLinksInNewWindow,
			}))
		);
		category.services = orderByIds(category.services, settings.serviceOrder[category.id] ?? []);
	}

	return orderByIds(categories, settings.categoryOrder);
}

function parseWebsiteWidth(value: unknown): "fixed" | "full" {
	if (typeof value === "undefined" || value === "fixed" || value === "full") {
		return value === "full" ? "full" : "fixed";
	}
	throw new HomepageValidationError("websiteWidth must be fixed or full.");
}

function parseIntegerSetting(
	value: unknown,
	label: string,
	defaultValue: number,
	minimum: number,
	maximum: number
): number {
	if (typeof value === "undefined") {
		return defaultValue;
	}
	if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
		throw new HomepageValidationError(`${label} must be a whole number between ${minimum} and ${maximum}.`);
	}
	return value;
}

function parseBoolean(value: unknown, label: string): boolean {
	if (typeof value === "undefined") {
		return false;
	}
	if (typeof value !== "boolean") {
		throw new HomepageValidationError(`${label} must be a boolean.`);
	}
	return value;
}

function stableId(prefix: string, parts: string[]): string {
	const hash = createHash("sha256").update(parts.join("\0")).digest("hex").slice(0, 20);
	return `${prefix}-${hash}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCustomCategories(value: unknown, baseCategoryIds: Set<string>): ICustomCategory[] {
	if (!Array.isArray(value)) {
		throw new HomepageValidationError("customCategories must be an array.");
	}

	const seen = new Set<string>();
	return value.map(category => {
		if (!isRecord(category) || typeof category.id !== "string" || typeof category.category !== "string") {
			throw new HomepageValidationError("Each custom category needs an id and a name.");
		}
		if (
			!/^custom-category-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(category.id) ||
			baseCategoryIds.has(category.id) ||
			seen.has(category.id)
		) {
			throw new HomepageValidationError("A custom category id is invalid or duplicated.");
		}

		const name = category.category.trim();
		if (name.length === 0 || name.length > 80) {
			throw new HomepageValidationError("Category names must be between 1 and 80 characters.");
		}

		seen.add(category.id);
		return { id: category.id, category: name };
	});
}

function parseCustomServices(
	value: unknown,
	categoryIds: Set<string>,
	defaultServiceIds: Set<string>,
	strict: boolean
): Record<string, ICustomService[]> {
	if (!isRecord(value)) {
		throw new HomepageValidationError("customServices must be an object.");
	}

	const serviceIds = new Set<string>();
	const parsed: Record<string, ICustomService[]> = {};

	for (const [categoryId, services] of Object.entries(value)) {
		if (!categoryIds.has(categoryId)) {
			if (strict) {
				throw new HomepageValidationError("Custom links must belong to an existing category.");
			}
			continue;
		}
		if (!Array.isArray(services)) {
			throw new HomepageValidationError("Custom links must belong to an existing category.");
		}

		parsed[categoryId] = services.map(service => {
			if (!isRecord(service)) {
				throw new HomepageValidationError("Each custom link must be an object.");
			}

			const id = parseString(service.id, "link id", 80);
			const name = parseString(service.name, "link name", 120);
			const uri = parseString(service.uri, "link URL", 2048);
			let url: URL;
			try {
				url = new URL(uri);
			} catch {
				throw new HomepageValidationError("Link URL must be a valid HTTP or HTTPS URL.");
			}
			if (url.protocol !== "http:" && url.protocol !== "https:") {
				throw new HomepageValidationError("Link URLs must use HTTP or HTTPS.");
			}
			if (
				!/^custom-service-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
				defaultServiceIds.has(id) ||
				serviceIds.has(id)
			) {
				throw new HomepageValidationError("A custom link id is invalid or duplicated.");
			}

			const description =
				service.description === undefined
					? undefined
					: parseString(service.description, "description", 280, true);
			const icon = service.icon === undefined ? undefined : parseIcon(service.icon);
			if (service.newWindow !== undefined && typeof service.newWindow !== "boolean") {
				throw new HomepageValidationError("newWindow must be a boolean.");
			}

			serviceIds.add(id);
			return {
				id,
				name,
				uri: url.toString(),
				...(description ? { description } : {}),
				...(icon ? { icon } : {}),
				...(typeof service.newWindow === "boolean" ? { newWindow: service.newWindow } : {}),
			};
		});
	}

	return parsed;
}

function parseDefaultServiceCategories(
	value: unknown,
	defaultServiceIds: Set<string>,
	categoryIds: Set<string>,
	strict: boolean
): Record<string, string> {
	if (typeof value === "undefined") {
		return {};
	}
	if (!isRecord(value)) {
		throw new HomepageValidationError("defaultServiceCategories must be an object.");
	}

	const parsed: Record<string, string> = {};
	for (const [serviceId, categoryId] of Object.entries(value)) {
		if (!defaultServiceIds.has(serviceId) || typeof categoryId !== "string" || !categoryIds.has(categoryId)) {
			if (strict) {
				throw new HomepageValidationError("A default link references an unknown category or link.");
			}
			continue;
		}
		parsed[serviceId] = categoryId;
	}
	return parsed;
}

function parseIcon(value: unknown): string {
	const icon = parseString(value, "icon", 2048);
	if (icon.startsWith("selfhst-") && /^[a-z0-9][a-z0-9._-]{0,120}$/i.test(icon.slice("selfhst-".length))) {
		return icon;
	}
	if (icon.startsWith("mdi-") && /^[a-z0-9][a-z0-9-]{0,120}$/i.test(icon.slice(4))) {
		return icon;
	}
	if (/^[a-z0-9][a-z0-9._-]{0,120}$/i.test(icon)) {
		return icon;
	}
	if (/^\/api\/icons\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(icon)) {
		return icon;
	}
	if (/^\/icons\/[a-z0-9/_.-]+$/i.test(icon) && !icon.includes("..")) {
		return icon;
	}
	if (icon.startsWith("https://")) {
		try {
			const url = new URL(icon);
			if (url.username || url.password) {
				throw new HomepageValidationError("Icon URLs cannot contain credentials.");
			}
			return url.toString();
		} catch (error) {
			if (error instanceof HomepageValidationError) {
				throw error;
			}
			throw new HomepageValidationError("Icon URL is invalid.");
		}
	}

	throw new HomepageValidationError("Icons must be a selfhst/mdi name, a local PNG, or an HTTPS URL.");
}

function parseServiceOrder(
	value: unknown,
	categoryIds: Set<string>,
	base: IHomepageCategory[],
	customCategories: ICustomCategory[],
	customServices: Record<string, ICustomService[]>,
	defaultServiceCategories: Record<string, string>,
	strict: boolean
): Record<string, string[]> {
	if (!isRecord(value)) {
		throw new HomepageValidationError("serviceOrder must be an object.");
	}

	const serviceIdsByCategory = new Map<string, Set<string>>();
	for (const category of base) {
		serviceIdsByCategory.set(category.id, new Set(customServices[category.id]?.map(service => service.id) ?? []));
		for (const service of category.services) {
			const targetCategoryId = defaultServiceCategories[service.id] ?? category.id;
			serviceIdsByCategory.get(targetCategoryId)?.add(service.id);
		}
	}
	for (const category of customCategories) {
		serviceIdsByCategory.set(category.id, new Set((customServices[category.id] ?? []).map(service => service.id)));
	}
	for (const [serviceId, categoryId] of Object.entries(defaultServiceCategories)) {
		serviceIdsByCategory.get(categoryId)?.add(serviceId);
	}

	const parsed: Record<string, string[]> = {};
	for (const [categoryId, ids] of Object.entries(value)) {
		if (!categoryIds.has(categoryId)) {
			if (strict) {
				throw new HomepageValidationError("A service order references an unknown category.");
			}
			continue;
		}
		parsed[categoryId] = parseIdArray(
			ids,
			"serviceOrder",
			serviceIdsByCategory.get(categoryId) ?? new Set(),
			strict
		);
	}

	for (const category of [...base, ...customCategories]) {
		const categoryServices = serviceIdsByCategory.get(category.id) ?? new Set();
		const orderedIds = parsed[category.id] ?? [];
		for (const serviceId of categoryServices) {
			if (!orderedIds.includes(serviceId)) {
				orderedIds.push(serviceId);
			}
		}
		parsed[category.id] = orderedIds;
	}

	return parsed;
}

function parseIdArray(value: unknown, label: string, allowedIds: Set<string>, strict: boolean): string[] {
	if (!Array.isArray(value)) {
		throw new HomepageValidationError(`${label} must be an array.`);
	}

	const seen = new Set<string>();
	return value.flatMap(id => {
		if (typeof id !== "string" || seen.has(id)) {
			throw new HomepageValidationError(`${label} contains an unknown or duplicated id.`);
		}
		if (!allowedIds.has(id)) {
			if (strict) {
				throw new HomepageValidationError(`${label} contains an unknown or duplicated id.`);
			}
			return [];
		}
		seen.add(id);
		return [id];
	});
}

function parseString(value: unknown, label: string, maxLength: number, allowEmpty = false): string {
	if (typeof value !== "string") {
		throw new HomepageValidationError(`${label} must be text.`);
	}

	const result = value.trim();
	if ((!allowEmpty && result.length === 0) || result.length > maxLength) {
		throw new HomepageValidationError(
			`${label} must be ${allowEmpty ? "at most" : "between 1 and"} ${maxLength} characters.`
		);
	}
	return result;
}

function orderByIds<T extends { id: string }>(items: T[], ids: string[]): T[] {
	const itemById = new Map(items.map(item => [item.id, item]));
	const ordered = ids.flatMap(id => {
		const item = itemById.get(id);
		return item ? [item] : [];
	});
	const seen = new Set(ordered.map(item => item.id));
	return [...ordered, ...items.filter(item => !seen.has(item.id))];
}
