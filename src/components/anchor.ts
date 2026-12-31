import { is } from "../shared/is";
import { escapeHtml } from "../shared/html";
import { NEWWINDOW } from "../variables";

interface IProps {
	uri: string;
	title?: string;
	className?: string;
	children?: any;
	newWindow?: boolean;
}

export const Anchor = function (props: IProps) {
	const { uri, children, title, className, newWindow } = props;

	let newWindowLocal = NEWWINDOW;

	if (!is.null(newWindow)) {
		newWindowLocal = newWindow as boolean;
	}

	if (newWindowLocal) {
		return `
			<a href="${escapeHtml(uri)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(title || "")}" class="${escapeHtml(className || "")}">
				${children}
			</a>
		`;
	}

	return `
		<a href="${escapeHtml(uri)}" title="${escapeHtml(title || "")}" class="${escapeHtml(className || "")}">
			${children}
		</a>
	`;
};
