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
import { MutableRefObject, useLayoutEffect, useRef } from 'react';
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
	onCommit: (event?: MouseEvent | TouchEvent) => void;
}

export const MarkupTextEditor = ({ element, layerOffset, maxWidth, inputRef, onResize, onChange, onCommit }: IProps) => {
	const initialWidth = useRef(element.width);
	const initialMaxWidth = useRef(Math.max(40, maxWidth, element.width || 0));

	// Only differs from what's on screen on mount and after undo or redo.
	useLayoutEffect(() => {
		const input = inputRef.current;
		if (input.innerText === element.text) return;
		input.innerText = element.text;
		window.getSelection().selectAllChildren(input);
		window.getSelection().collapseToEnd();
	}, [element.text, inputRef]);

	useLayoutEffect(() => {
		const input = inputRef.current;
		input.focus();
		const updateSize = () => onResize({ width: input.offsetWidth, height: input.offsetHeight });
		updateSize();
		const observer = new ResizeObserver(updateSize);
		observer.observe(input);
		return () => observer.disconnect();
	}, [inputRef, onResize]);

	return (
		<ClickAwayListener mouseEvent="onMouseDown" touchEvent="onTouchStart" onClickAway={onCommit}>
			<Editor style={getEditorPositionStyle(element, layerOffset)}>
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
