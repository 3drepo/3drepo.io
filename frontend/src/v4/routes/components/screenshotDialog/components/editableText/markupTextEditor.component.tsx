/**
 *  Copyright (C) 2026 3D Repo Ltd
 *
 *  This program is free software: you can redistribute it and/or modify
 *  it under the terms of the GNU Affero General Public License as
 *  published by the Free Software Foundation, either version 3 of the
 *  License, or (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU Affero General Public License for more details.
 *
 *  You should have received a copy of the GNU Affero General Public License
 *  along with this program.  If not, see <http://www.gnu.org/licenses/>.
 */
import { MutableRefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { ClickAwayListener } from '@mui/material';
import { EDITABLE_TEXTAREA_NAME, EDITABLE_TEXTAREA_PLACEHOLDER } from '../../screenshotDialog.helpers';
import { Editor, Input } from './markupTextEditor.styles';

export interface MarkupTextDraft {
	name: string;
	text: string;
	color: string;
	fontSize: number;
	x: number;
	y: number;
	width?: number;
	rotation?: number;
	scaleX?: number;
	scaleY?: number;
}

export const getEditorPositionStyle = (element: MarkupTextDraft, layerOffset: { x: number, y: number }) => ({
	left: `${element.x + layerOffset.x}px`,
	top: `${element.y + layerOffset.y}px`,
	transform: `rotate(${element.rotation || 0}deg) scale(${element.scaleX ?? 1}, ${element.scaleY ?? 1})`,
});

interface IProps {
	element: MarkupTextDraft;
	layerOffset: { x: number, y: number };
	maxWidth: number;
	inputRef: MutableRefObject<HTMLDivElement>;
	onResize: (size: { width: number, height: number }) => void;
	onChange: (changes: Partial<MarkupTextDraft>) => void;
	onPreview: (changes: Partial<MarkupTextDraft>) => void;
	onCommit: (event?: MouseEvent | TouchEvent) => void;
}

export const MarkupTextEditor = ({ element, layerOffset, maxWidth, inputRef, onResize, onChange, onPreview, onCommit }: IProps) => {
	const initialWidth = useRef(element.width);
	const initialMaxWidth = useRef(Math.max(40, maxWidth, element.width || 0));
	const dragRef = useRef<{
		pointerId: number;
		clientX: number;
		clientY: number;
		x: number;
		y: number;
		lastX: number;
		lastY: number;
	}>(null);
	const pointerMoveRef = useRef<(event: globalThis.PointerEvent) => void>(null);
	const pointerUpRef = useRef<(event: globalThis.PointerEvent) => void>(null);

	useEffect(() => () => {
		if (pointerMoveRef.current) window.removeEventListener('pointermove', pointerMoveRef.current);
		if (pointerUpRef.current) {
			window.removeEventListener('pointerup', pointerUpRef.current);
			window.removeEventListener('pointercancel', pointerUpRef.current);
		}
	}, []);

	const isPointOnTextEdge = (clientX: number, clientY: number) => {
		const input = inputRef.current;
		if (!input) return false;
		const containerBounds = input.parentElement.parentElement.getBoundingClientRect();

		const radians = (element.rotation || 0) * Math.PI / 180;
		const cos = Math.cos(radians);
		const sin = Math.sin(radians);
		const scaleX = element.scaleX ?? 1;
		const scaleY = element.scaleY ?? 1;
		const originX = containerBounds.left + element.x + layerOffset.x;
		const originY = containerBounds.top + element.y + layerOffset.y;
		const screenX = clientX - originX;
		const screenY = clientY - originY;
		const rotatedX = cos * screenX + sin * screenY;
		const rotatedY = -sin * screenX + cos * screenY;
		const localX = rotatedX / scaleX;
		const localY = rotatedY / scaleY;
		const edgeSize = 8;

		if (localX < 0 || localX > input.offsetWidth || localY < 0 || localY > input.offsetHeight) return false;
		return localX <= edgeSize ||
			localX >= input.offsetWidth - edgeSize ||
			localY <= edgeSize ||
			localY >= input.offsetHeight - edgeSize;
	};

	const isOnTextEdge = (event: React.PointerEvent<HTMLDivElement>) =>
		isPointOnTextEdge(event.clientX, event.clientY);

	const setEditorCursor = (cursor: 'text' | 'move' | 'grabbing') => {
		if (inputRef.current) inputRef.current.style.cursor = cursor;
		inputRef.current?.parentElement?.style.setProperty('cursor', cursor);
	};

	const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
		if (!dragRef.current) setEditorCursor(isOnTextEdge(event) ? 'move' : 'text');
	};

	const handlePointerLeave = () => {
		if (!dragRef.current) setEditorCursor('text');
	};

	const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
		if (!isOnTextEdge(event)) return;

		event.preventDefault();
		event.stopPropagation();
		setEditorCursor('grabbing');
		dragRef.current = {
			pointerId: event.pointerId,
			clientX: event.clientX,
			clientY: event.clientY,
			x: element.x,
			y: element.y,
			lastX: element.x,
			lastY: element.y,
		};

		const handleMove = (pointerEvent: globalThis.PointerEvent) => {
			const drag = dragRef.current;
			if (!drag || pointerEvent.pointerId !== drag.pointerId) return;

			drag.lastX = drag.x + pointerEvent.clientX - drag.clientX;
			drag.lastY = drag.y + pointerEvent.clientY - drag.clientY;
			onPreview({ x: drag.lastX, y: drag.lastY });
		};
		pointerMoveRef.current = handleMove;

		const handleUp = (pointerEvent: globalThis.PointerEvent) => {
			if (pointerEvent.pointerId !== dragRef.current?.pointerId) return;
			const { lastX, lastY } = dragRef.current;
			dragRef.current = null;
			window.removeEventListener('pointermove', handleMove);
			window.removeEventListener('pointerup', handleUp);
			window.removeEventListener('pointercancel', handleUp);
			pointerMoveRef.current = null;
			pointerUpRef.current = null;
			onChange({ x: lastX, y: lastY });
			setEditorCursor('move');
		};
		pointerUpRef.current = handleUp;
		window.addEventListener('pointermove', handleMove);
		window.addEventListener('pointerup', handleUp);
		window.addEventListener('pointercancel', handleUp);
	};

	useLayoutEffect(() => {
		const input = inputRef.current;
		input.innerText = element.text;
		input.focus();
		const updateSize = () => onResize({ width: input.offsetWidth, height: input.offsetHeight });
		updateSize();
		const observer = new ResizeObserver(updateSize);
		observer.observe(input);
		return () => observer.disconnect();
	}, [inputRef, onResize]);

	return (
		<ClickAwayListener mouseEvent="onMouseDown" touchEvent="onTouchStart" onClickAway={onCommit}>
			<Editor style={getEditorPositionStyle(element, layerOffset)}
				onPointerMove={handlePointerMove}
				onPointerLeave={handlePointerLeave}
				onPointerDown={handlePointerDown}
			>
				<Input
					ref={inputRef}
					id={EDITABLE_TEXTAREA_NAME}
					$placeholder={EDITABLE_TEXTAREA_PLACEHOLDER}
					contentEditable
					suppressContentEditableWarning
					style={{
						color: element.color,
						fontSize: `${element.fontSize}px`,
						width: initialWidth.current,
						maxWidth: initialMaxWidth.current,
					}}
					onInput={() => onChange({ text: inputRef.current.innerText, width: inputRef.current.offsetWidth })}
					onKeyDown={(event) => {
						if (event.key === 'Enter' && !event.shiftKey) {
							event.preventDefault();
							onChange({ text: inputRef.current.innerText, width: inputRef.current.offsetWidth });
							onCommit();
						}
					}}
				/>
			</Editor>
		</ClickAwayListener>
	);
};
