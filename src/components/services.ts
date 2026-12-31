import { is } from "../shared/is";
import { escapeHtml } from "../shared/html";
import { IService } from "../shared/types";
import { Anchor } from "./anchor";
import { Icon } from "./icon";

interface IServicesProps {
	services: IService[];
	categoryBubblePadding?: boolean;
	showUserHiddenServices?: boolean;
}

export const Services = function (props: IServicesProps) {
	const { services, categoryBubblePadding, showUserHiddenServices } = props;
	const isUserHidden = (service: IService) => service.hidden === true && service.defaultHidden !== true;
	const visibleServices = services.filter(
		service => !service.hidden || (showUserHiddenServices === true && isUserHidden(service))
	);

	return `
		<ul class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-1 lg:gap-2 lg:gap-y-4">
			${visibleServices
				.map((service, index) => Service({ index, service, categoryBubblePadding, showUserHiddenServices }))
				.join("")}
		</ul>
	`;
};

interface IServiceProps {
	service: IService;
	index: number;
	categoryBubblePadding?: boolean;
	showUserHiddenServices?: boolean;
}

function Service(props: IServiceProps) {
	const { service, index, categoryBubblePadding, showUserHiddenServices } = props;

	const {
		name,
		uri,
		description,
		icon,
		iconLight,
		iconDark,
		iconBG,
		iconBubble,
		iconBubblePadding,
		iconColor,
		iconAspect,
		newWindow,
	} = service;

	const serviceIdAttribute = typeof service.id === "string" ? ` data-service-id="${escapeHtml(service.id)}"` : "";
	const hiddenByUser = showUserHiddenServices === true && service.hidden === true && service.defaultHidden !== true;
	const serviceClassName = hiddenByUser ? "p-4 hidden" : "p-4";

	return `
		<li class="${serviceClassName}"${serviceIdAttribute}>
		${Anchor({
			uri,
			newWindow,
			className: "flex gap-4",
			children: `${
				!is.null(icon) || !is.null(iconLight) || !is.null(iconDark)
					? `<span class="shrink-0 flex">${Icon({
							name,
							icon,
							iconLight,
							iconDark,
							uri,
							index,
							iconColor,
							iconBG,
							iconBubble,
							iconAspect,
							newWindow,
							categoryBubblePadding,
							iconBubblePadding,
						})}</span>`
					: ``
			}
		<div>
			<h3 class="text-lg mt-1 font-semibold line-clamp-1">${escapeHtml(name)}</h3>
			${!is.null(description) ? `<p class="text-sm text-black/50 dark:text-white/50 line-clamp-1">${escapeHtml(description as string)}</p>` : ``}
		</div>`,
		})}
			
		</li>
	`;
}
