import { is } from "../shared/is";
import { escapeHtml } from "../shared/html";

interface IProps {
	title?: string;
	icon?: string;
	userName?: string;
}

export const Header = function (props: IProps) {
	const { icon, title, userName } = props;
	const header = `
		<div class="p-2 xl:p-4 flex flex-nowrap justify-center items-center gap-2 xl:flex-wrap">
			${!is.null(icon) ? 
				(`<img src="${escapeHtml(icon as string)}" alt="${escapeHtml(title || "")}" class="inline-block w-16 h-16" />`) :
				``
			}
			<h1 data-page-title>${escapeHtml(String(title))}</h1>
		</div>
	`;
	if (!userName) {
		return header;
	}

	return `
		<div class="flex flex-col items-center">
			${header}
			<p class="px-2 pb-2 text-sm text-slate-600 dark:text-slate-300">Logged in as <strong class="font-semibold">${escapeHtml(userName)}</strong></p>
		</div>
	`;
};
