import { type Component, HStack, ScrollView, type ScrollViewScrollbar, VStack } from "@earendil-works/pi-tui";

/** Left column shown beside the transcript, as wide as `width` when the viewport allows it. */
export interface ChatViewportSidebar {
	readonly component: Component;
	readonly width: number;
	/** Hides the column for viewports it does not fit in. */
	readonly visible?: (viewportWidth: number) => boolean;
}

export interface ChatViewportOptions {
	readonly document: Component;
	readonly pendingMessages: Component;
	readonly status: Component;
	readonly editor: Component;
	readonly footer: Component;
	readonly widgetsAbove?: Component;
	readonly widgetsBelow?: Component;
	readonly sidebar?: ChatViewportSidebar;
	readonly scrollbar?: ScrollViewScrollbar;
	readonly scrollbarTrackStyle?: (text: string) => string;
	readonly scrollbarThumbStyle?: (text: string) => string;
}

export interface ChatViewport {
	readonly root: Component;
	readonly transcript: ScrollView;
}

/** Shared fullscreen transcript and fixed input-dock layout. */
export function createChatViewport(options: ChatViewportOptions): ChatViewport {
	const transcript = new ScrollView(options.document, {
		follow: "end",
		primary: true,
		overscroll: "chain",
		scrollbar: options.scrollbar ?? "auto",
		...(options.scrollbarTrackStyle === undefined ? {} : { scrollbarTrackStyle: options.scrollbarTrackStyle }),
		...(options.scrollbarThumbStyle === undefined ? {} : { scrollbarThumbStyle: options.scrollbarThumbStyle }),
	});
	const dock = new VStack([
		{ component: options.pendingMessages, shrink: 1, minSize: 0 },
		{ component: options.status, shrink: 1, minSize: 0 },
		...(options.widgetsAbove === undefined ? [] : [{ component: options.widgetsAbove, shrink: 1, minSize: 0 }]),
		{ component: options.editor, shrink: 1, minSize: 3 },
		...(options.widgetsBelow === undefined ? [] : [{ component: options.widgetsBelow, shrink: 1, minSize: 0 }]),
		{ component: options.footer, shrink: 1, minSize: 0 },
	]);
	const main = new VStack([
		{ component: transcript, basis: 0, grow: 1, shrink: 1, minSize: 1 },
		{ component: dock, basis: "auto", grow: 0, shrink: 1, minSize: 1 },
	]);
	const sidebar = options.sidebar;
	return {
		transcript,
		root:
			sidebar === undefined
				? main
				: new HStack(
						[
							{
								component: sidebar.component,
								basis: sidebar.width,
								grow: 0,
								shrink: 0,
								minSize: sidebar.width,
								maxSize: sidebar.width,
								visible: (viewport) => sidebar.visible?.(viewport.width) ?? true,
							},
							{ component: main, basis: 0, grow: 1, shrink: 1, minSize: 1 },
						],
						// One blank column keeps the transcript border off the sidebar edge.
						{ gap: 1 },
					),
	};
}
