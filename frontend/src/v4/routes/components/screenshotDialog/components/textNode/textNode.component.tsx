/**
 *  Copyright (C) 2017 3D Repo Ltd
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
import { forwardRef, useEffect, useRef } from 'react';
import { Text, Transformer } from 'react-konva';
import Konva from 'konva';
import { cursorStylesEvents, useHandleBubbling } from '../drawnObjects.hooks';

interface IProps {
	element: any;
	isSelected: boolean;
	handleChange: (props: any) => void;
	onSelect?: () => void;
}

const NonDraggableText = forwardRef<any, any>((props, ref) => (
	<Text ref={ref} {...props} draggable={false} />
));

const DraggableText = forwardRef<any, any>((props, ref) => (
	<Text ref={ref} {...props} draggable />
));

export const TextNode = ({ element, isSelected, handleChange, onSelect }: IProps) => {
	const { color, ...elementProps } = element;
	const shape = useRef<any>(null);
	const transformer = useRef<any>(null);
	const handleBubbling = useHandleBubbling(isSelected);

	useEffect(() => {
		if (isSelected && transformer.current && shape.current) {
			transformer.current.nodes([shape.current]);
			transformer.current.getLayer().batchDraw();
		}
	}, [isSelected]);
	const TextComponent = isSelected ? DraggableText : NonDraggableText;
	const cursorEvents = cursorStylesEvents();
	const handleMouseDown = (event: Konva.KonvaEventObject<MouseEvent>) => {
		if (isSelected) {
			handleBubbling.onMouseDown(event);
			cursorEvents.onMouseDown(event);
		} else if (onSelect) {
			event.cancelBubble = true;
		}
	};
	const handleTouchStart = (event: Konva.KonvaEventObject<TouchEvent>) => {
		if (isSelected) {
			handleBubbling.onTouchStart(event);
		}
		if (onSelect) {
			event.cancelBubble = true;
			onSelect();
		}
	};
	const handleClick = (event: Konva.KonvaEventObject<MouseEvent>) => {
		if (onSelect) {
			event.cancelBubble = true;
			onSelect();
		}
	};

	return (
		<>
			<TextComponent
				ref={shape}
				{...elementProps}
				text={elementProps.text}
				fill={color}
				onDragEnd={(e) => {
					handleChange({
						...element,
						x: e.target.x(),
						y: e.target.y()
					});
				}}
				onTransformEnd={() => {
					const node = shape.current;
					handleChange({
						...element,
						x: node.x(),
						y: node.y(),
						rotation: node.rotation(),
					});
				}}
				{...(isSelected ? cursorEvents : {})}
				onMouseDown={handleMouseDown}
				onTouchStart={handleTouchStart}
				onClick={handleClick}
			/>
			{isSelected && <Transformer ref={transformer} resizeEnabled={false} {...handleBubbling} />}
		</>
	);
};
