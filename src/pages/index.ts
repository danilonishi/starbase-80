import { Header } from "../components/header";
import { ServiceCatalogList } from "../components/service-catalogs";
import { getBaseCategories } from "../shared/homepage";
import { IServiceCategory } from "../shared/types";
import { SHOWHEADER, SHOWHEADERLINE, SHOWHEADERTOP } from "../variables";

interface IProps {
	title?: string;
	icon?: string;
	userName?: string;
	categories?: IServiceCategory[];
	websiteWidth?: "fixed" | "full";
}

export const IndexPage = function (props: IProps): string {
	const { icon, title, userName, categories, websiteWidth = "fixed" } = props;
	const myServices = categories ?? getBaseCategories();

	let headerClassName = "p-4";

	if (SHOWHEADERTOP) {
		headerClassName += " w-full";
	} else {
		headerClassName += " w-full xl:w-auto xl:max-w-xs xl:min-h-screen";
	}

	if (SHOWHEADERLINE) {
		headerClassName += " border-0 border-solid border-gray-300 dark:border-gray-700";

		if (SHOWHEADERTOP) {
			headerClassName += " border-b";
		} else {
			headerClassName += " border-b xl:border-r xl:border-b-0";
		}
	}

	let pageWrapperClassName = `min-h-screen flex flex-col ${
		websiteWidth === "full" ? "max-w-none" : "max-w-(--breakpoint-2xl)"
	} mx-auto`;

	if (!SHOWHEADERTOP) {
		pageWrapperClassName += " xl:flex-row";
	}

	let serviceCatalogListWrapperClassName = "p-4 grow";

	if (!SHOWHEADERTOP) {
		serviceCatalogListWrapperClassName += " min-h-screen";
	}

	return `
		<div class="min-h-screen">
			<div class="${pageWrapperClassName}"${userName ? ` data-homepage-width="${websiteWidth}"` : ``}>
				${
					SHOWHEADER
						? `
					<div class="${headerClassName}">
					${Header({ icon, title, userName })}
					${userName ? `<div data-homepage-toolbar class="mt-4"></div>` : ``}
					</div>
				`
						: ``
				}
				<div class="${serviceCatalogListWrapperClassName}">
				${ServiceCatalogList({ categories: myServices, homepage: Boolean(userName) })}
				</div>
			</div>
		</div>
	`;
};
