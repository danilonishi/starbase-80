(() => {
	const createElement = (tag, className, text) => {
		const element = document.createElement(tag);
		if (className) element.className = className;
		if (typeof text === "string") element.textContent = text;
		return element;
	};

	const request = async (url, options = {}) => {
		const response = await fetch(url, {
			credentials: "same-origin",
			...options,
		});
		if (response.status === 401) {
			window.location.assign("/auth/login");
			throw new Error("Your session expired. Signing in again.");
		}
		if (!response.ok) {
			let message = `Request failed (${response.status}).`;
			try {
				const result = await response.json();
				if (typeof result.error === "string") message = result.error;
			} catch (parseError) {
				if (!(parseError instanceof SyntaxError)) throw parseError;
			}
			throw new Error(message);
		}
		return response;
	};

	const move = (items, id, direction) => {
		const index = items.indexOf(id);
		const next = index + direction;
		if (index < 0 || next < 0 || next >= items.length) return;
		[items[index], items[next]] = [items[next], items[index]];
	};

	const addIconPreview = dialog => {
		const form = dialog.querySelector("form");
		const input = form.elements.icon;
		const fileInput = form.elements.iconFile;
		const preview = dialog.querySelector("[data-icon-preview]");
		let objectUrl;

		const update = () => {
			if (objectUrl) {
				URL.revokeObjectURL(objectUrl);
				objectUrl = undefined;
			}

			const file = fileInput.files[0];
			const value = input.value.trim();
			let imageUrl = "";
			let materialIcon = "";
			if (file) {
				objectUrl = URL.createObjectURL(file);
				imageUrl = objectUrl;
			} else if (value.startsWith("selfhst-")) {
				imageUrl = `https://cdn.jsdelivr.net/gh/selfhst/icons/png/${encodeURIComponent(value.slice(8).replace(/\.svg$|\.png$/i, ""))}.png`;
			} else if (value.startsWith("mdi-")) {
				materialIcon = value.slice(4);
			} else if (/^[a-z0-9][a-z0-9._-]*$/i.test(value)) {
				imageUrl = `https://cdn.jsdelivr.net/gh/walkxcode/dashboard-icons/png/${encodeURIComponent(value.replace(/\.svg$|\.png$|\.jpg$/i, ""))}.png`;
			} else if (value.startsWith("/api/icons/") || value.startsWith("/icons/") || value.startsWith("https://")) {
				imageUrl = value;
			}

			preview.replaceChildren();
			if (materialIcon) {
				const icon = createElement("span", "h-16 w-16 bg-slate-800");
				const maskUrl = `url(https://cdn.jsdelivr.net/npm/@mdi/svg@latest/svg/${encodeURIComponent(materialIcon)}.svg)`;
				icon.style.mask = `${maskUrl} center / contain no-repeat`;
				icon.style.webkitMask = `${maskUrl} center / contain no-repeat`;
				preview.append(icon);
			} else if (imageUrl) {
				const image = createElement("img", "h-16 w-16 rounded-xl object-contain");
				image.alt = "Icon preview";
				image.src = imageUrl;
				image.onerror = () => {
					preview.textContent = "Icon preview unavailable.";
				};
				preview.append(image);
			}
		};

		input.addEventListener("input", update);
		fileInput.addEventListener("change", update);
		return update;
	};

	const showError = (target, error) => {
		target.textContent = error instanceof Error ? error.message : "The request could not be completed.";
		target.classList.remove("hidden");
	};

	const initialize = async () => {
		try {
			const response = await request("/api/homepage");
			const model = await response.json();
			const settings = model.settings;

			const toolbar = createElement(
				"div",
				"fixed right-4 top-4 z-40 flex items-center gap-3 rounded-xl border border-slate-200 bg-white/95 px-3 py-2 shadow-lg dark:border-slate-700 dark:bg-gray-900/95"
			);
			const identity = createElement(
				"span",
				"hidden text-sm text-slate-600 sm:inline dark:text-slate-300",
				model.user.name
			);
			const editButton = createElement(
				"button",
				"rounded-lg bg-slate-800 px-3 py-2 text-sm font-semibold text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900",
				"Edit homepage"
			);
			editButton.type = "button";
			toolbar.append(identity, editButton);
			document.body.append(toolbar);

			const editor = document.createElement("dialog");
			editor.className =
				"max-h-[90vh] w-[min(56rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/50 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-100";
			editor.innerHTML = `
				<div class="flex max-h-[90vh] flex-col">
					<header class="flex items-center justify-between border-b border-slate-200 p-5 dark:border-slate-700">
						<div><h2 class="text-xl font-semibold">Personalize your homepage</h2><p class="mt-1 text-sm text-slate-500 dark:text-slate-400">Changes are saved to your account.</p></div>
						<button type="button" data-close class="rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Close</button>
					</header>
					<div class="flex gap-2 border-b border-slate-200 p-4 dark:border-slate-700">
						<button type="button" data-add-category class="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800">Add category</button>
					</div>
					<div data-categories class="min-h-0 grow space-y-4 overflow-y-auto p-4"></div>
					<footer class="flex items-center justify-between gap-4 border-t border-slate-200 p-4 dark:border-slate-700">
						<p data-save-error class="hidden text-sm text-red-600" role="alert"></p>
						<button type="button" data-save class="ml-auto rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-500">Save changes</button>
					</footer>
				</div>`;
			document.body.append(editor);

			const linkDialog = document.createElement("dialog");
			linkDialog.className =
				"w-[min(32rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/50 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-100";
			linkDialog.innerHTML = `
				<form class="space-y-4 p-6">
					<h2 class="text-xl font-semibold">Add a link</h2>
					<label class="block text-sm font-medium">Name<input name="name" required maxlength="120" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<label class="block text-sm font-medium">URL<input name="uri" type="url" required maxlength="2048" placeholder="https://" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<label class="block text-sm font-medium">Description (optional)<input name="description" maxlength="280" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<label class="block text-sm font-medium">Icon name or URL<input name="icon" maxlength="2048" placeholder="selfhst-home-assistant or mdi-home" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<a href="https://selfh.st/icons/" target="_blank" rel="noopener noreferrer" class="inline-block text-sm text-blue-600 underline dark:text-blue-400">Browse selfh.st icons</a>
					<label class="block text-sm font-medium">Or upload a PNG (max 2 MB)<input name="iconFile" type="file" accept="image/png" class="mt-1 block w-full text-sm"></label>
					<div data-icon-preview class="min-h-16 text-sm text-slate-500 dark:text-slate-400"></div>
					<p data-link-error class="hidden text-sm text-red-600" role="alert"></p>
					<div class="flex justify-end gap-2">
						<button type="button" data-cancel class="rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
						<button type="submit" class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500">Add link</button>
					</div>
				</form>`;
			document.body.append(linkDialog);

			const categoryDialog = document.createElement("dialog");
			categoryDialog.className =
				"w-[min(28rem,calc(100vw-2rem))] max-w-none rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-black/50 dark:border-slate-700 dark:bg-gray-900 dark:text-slate-100";
			categoryDialog.innerHTML = `
				<form class="space-y-4 p-6">
					<h2 class="text-xl font-semibold">Add a category</h2>
					<label class="block text-sm font-medium">Category name<input name="category" required maxlength="80" class="mt-1 w-full rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-600"></label>
					<div class="flex justify-end gap-2">
						<button type="button" data-cancel class="rounded-lg px-3 py-2 text-sm hover:bg-slate-100 dark:hover:bg-slate-800">Cancel</button>
						<button type="submit" class="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-500">Add category</button>
					</div>
				</form>`;
			document.body.append(categoryDialog);

			const updateIconPreview = addIconPreview(linkDialog);
			let activeCategoryId;
			const renderEditor = () => {
				const container = editor.querySelector("[data-categories]");
				container.replaceChildren();

				const orderedCategories = settings.categoryOrder
					.map(id => model.categories.find(category => category.id === id))
					.filter(Boolean);
				for (const category of orderedCategories) {
					const section = createElement(
						"section",
						"rounded-xl border border-slate-200 p-4 dark:border-slate-700"
					);
					const heading = createElement("div", "mb-3 flex items-center gap-2");
					const name = createElement("h3", "mr-auto font-semibold", category.category);
					const type = createElement(
						"span",
						"rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300",
						category.isDefault ? "Default" : "Your category"
					);
					const up = createElement(
						"button",
						"rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800",
						"↑"
					);
					up.type = "button";
					up.title = "Move category up";
					up.disabled = settings.categoryOrder.indexOf(category.id) === 0;
					up.addEventListener("click", () => {
						move(settings.categoryOrder, category.id, -1);
						renderEditor();
					});
					const down = createElement(
						"button",
						"rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800",
						"↓"
					);
					down.type = "button";
					down.title = "Move category down";
					down.disabled = settings.categoryOrder.indexOf(category.id) === settings.categoryOrder.length - 1;
					down.addEventListener("click", () => {
						move(settings.categoryOrder, category.id, 1);
						renderEditor();
					});
					heading.append(name, type, up, down);
					section.append(heading);

					const services = settings.serviceOrder[category.id] || [];
					const orderedServices = services
						.map(id => category.services.find(service => service.id === id))
						.filter(Boolean);
					for (const service of orderedServices) {
						const row = createElement(
							"div",
							"flex items-center gap-2 border-t border-slate-100 py-2 first:border-t-0 dark:border-slate-800"
						);
						const serviceName = createElement("span", "min-w-0 flex-1 truncate text-sm", service.name);
						row.append(serviceName);
						if (service.isDefault) {
							const label = createElement(
								"label",
								"flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300"
							);
							const toggle = createElement("input");
							toggle.type = "checkbox";
							toggle.checked = !service.hidden;
							toggle.disabled = service.defaultHidden === true;
							toggle.setAttribute("aria-label", `Show ${service.name}`);
							toggle.addEventListener("change", () => {
								const hidden = settings.hiddenDefaultServiceIds;
								if (toggle.checked) {
									settings.hiddenDefaultServiceIds = hidden.filter(id => id !== service.id);
								} else if (!hidden.includes(service.id)) {
									hidden.push(service.id);
								}
							});
							label.append(toggle, document.createTextNode("Show"));
							row.append(label);
						} else {
							const remove = createElement(
								"button",
								"rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950",
								"Remove"
							);
							remove.type = "button";
							remove.addEventListener("click", () => removeLink(category.id, service.id));
							row.append(remove);
						}

						const index = services.indexOf(service.id);
						for (const [direction, text, title] of [
							[-1, "↑", "Move link up"],
							[1, "↓", "Move link down"],
						]) {
							const button = createElement(
								"button",
								"rounded px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800",
								text
							);
							button.type = "button";
							button.title = title;
							button.disabled = index + direction < 0 || index + direction >= services.length;
							button.addEventListener("click", () => {
								move(services, service.id, direction);
								renderEditor();
							});
							row.append(button);
						}
						section.append(row);
					}

					const actions = createElement("div", "mt-3 flex items-center gap-2");
					const addLink = createElement(
						"button",
						"rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800",
						"Add link"
					);
					addLink.type = "button";
					addLink.addEventListener("click", () => {
						activeCategoryId = category.id;
						linkDialog.querySelector("form").reset();
						linkDialog.querySelector("[data-link-error]").classList.add("hidden");
						updateIconPreview();
						linkDialog.showModal();
					});
					actions.append(addLink);
					if (!category.isDefault) {
						const removeCategory = createElement(
							"button",
							"rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-950",
							"Remove category"
						);
						removeCategory.type = "button";
						removeCategory.addEventListener("click", () => {
							settings.customCategories = settings.customCategories.filter(
								item => item.id !== category.id
							);
							delete settings.customServices[category.id];
							delete settings.serviceOrder[category.id];
							settings.categoryOrder = settings.categoryOrder.filter(id => id !== category.id);
							model.categories = model.categories.filter(item => item.id !== category.id);
							renderEditor();
						});
						actions.append(removeCategory);
					}
					section.append(actions);
					container.append(section);
				}
			};

			const removeLink = (categoryId, serviceId) => {
				settings.customServices[categoryId] = (settings.customServices[categoryId] || []).filter(
					service => service.id !== serviceId
				);
				settings.serviceOrder[categoryId] = (settings.serviceOrder[categoryId] || []).filter(
					id => id !== serviceId
				);
				const category = model.categories.find(item => item.id === categoryId);
				if (category) category.services = category.services.filter(service => service.id !== serviceId);
				renderEditor();
			};

			editButton.addEventListener("click", () => {
				renderEditor();
				editor.showModal();
			});
			editor.querySelector("[data-close]").addEventListener("click", () => editor.close());
			editor.querySelector("[data-add-category]").addEventListener("click", () => {
				categoryDialog.querySelector("form").reset();
				categoryDialog.showModal();
			});
			editor.querySelector("[data-save]").addEventListener("click", async () => {
				const error = editor.querySelector("[data-save-error]");
				error.classList.add("hidden");
				try {
					await request("/api/homepage", {
						method: "PUT",
						headers: { "Content-Type": "application/json" },
						body: JSON.stringify(settings),
					});
					window.location.reload();
				} catch (reason) {
					showError(error, reason);
				}
			});

			categoryDialog.querySelector("form").addEventListener("submit", event => {
				event.preventDefault();
				const categoryName = categoryDialog.querySelector("input[name=category]").value.trim();
				if (!categoryName) return;
				const id = `custom-category-${crypto.randomUUID()}`;
				settings.customCategories.push({ id, category: categoryName });
				settings.customServices[id] = [];
				settings.serviceOrder[id] = [];
				settings.categoryOrder.push(id);
				model.categories.push({ id, category: categoryName, isDefault: false, services: [] });
				categoryDialog.close();
				renderEditor();
			});

			linkDialog.querySelector("form").addEventListener("submit", async event => {
				event.preventDefault();
				const form = event.currentTarget;
				const error = linkDialog.querySelector("[data-link-error]");
				error.classList.add("hidden");
				try {
					const formData = new FormData(form);
					let icon = String(formData.get("icon") || "").trim();
					const file = formData.get("iconFile");
					if (file instanceof File && file.size > 0) {
						const upload = await request("/api/icons", {
							method: "POST",
							headers: { "Content-Type": "image/png" },
							body: file,
						});
						icon = (await upload.json()).icon;
					}

					const service = {
						id: `custom-service-${crypto.randomUUID()}`,
						name: String(formData.get("name") || "").trim(),
						uri: String(formData.get("uri") || "").trim(),
					};
					const description = String(formData.get("description") || "").trim();
					if (description) service.description = description;
					if (icon) service.icon = icon;

					settings.customServices[activeCategoryId] ||= [];
					settings.customServices[activeCategoryId].push(service);
					settings.serviceOrder[activeCategoryId] ||= [];
					settings.serviceOrder[activeCategoryId].push(service.id);
					const category = model.categories.find(item => item.id === activeCategoryId);
					category.services.push({ ...service, isDefault: false });
					linkDialog.close();
					renderEditor();
				} catch (reason) {
					showError(error, reason);
				}
			});

			for (const dialog of [linkDialog, categoryDialog]) {
				dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
			}
		} catch (error) {
			if (error instanceof Error && error.message.startsWith("Your session expired.")) return;
			console.error("Could not load homepage settings:", error);
			const message = createElement(
				"p",
				"fixed bottom-4 right-4 z-50 rounded-lg bg-red-700 px-4 py-3 text-sm text-white shadow-lg",
				error instanceof Error ? error.message : "Could not load your homepage settings."
			);
			message.setAttribute("role", "alert");
			document.body.append(message);
		}
	};

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", initialize, { once: true });
	} else {
		void initialize();
	}
})();
