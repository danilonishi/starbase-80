export interface IServiceCategory {
	id?: string;
	isDefault?: boolean;
	category: string;
	hiddenByUser?: boolean;
	bubble?: boolean;
	bubbleBGLight?: string;
	bubbleBGDark?: string;
	services: IService[];
	iconBubblePadding?: boolean;
}

export interface IService {
	id?: string;
	isDefault?: boolean;
	name: string;
	uri: string;

	hidden?: boolean;
	defaultHidden?: boolean;
	description?: string;
	icon?: string;
	iconLight?: string;
	iconDark?: string;
	iconColor?: string;
	iconBG?: string;
	iconBubble?: boolean;
	iconBubblePadding?: boolean;
	iconAspect?: IconAspect;

	newWindow?: boolean;
}

export type IconAspect = "square" | "width" | "height";
