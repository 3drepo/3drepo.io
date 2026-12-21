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
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Konva from 'konva';
import { Rect, Transformer } from 'react-konva';
import { cursorStylesEvents, useHandleBubbling } from '../drawnObjects.hooks';
import { MarkupTextDraft } from './markupTextEditor.component';

export const TEXT_EDITOR_TRANSFORMER_NAME = 'text-editor-transformer';

export interface MarkupTextTransformerRef {
	setPosition: (position: { x: number, y: number }) => void;
}

// Konva names the transformer's draggable overdraw area 'back'.
const isTransformerBack = (event: Konva.KonvaEventObject<Event>) => event.target.name() === 'back';

const setCursor = (event: Konva.KonvaEventObject<Event>, cursor: string) => {
	event.target.getStage().container().style.cursor = cursor;
};

interface IProps {
	element: MarkupTextDraft;
	size: { width: number, height: number };
	layerOffset: { x: number, y: number };
	stageSize: { width: number, height: number };
	onChange: (changes: Partial<MarkupTextDraft>) => void;
	onPreview: (changes: Partial<MarkupTextDraft>) => void;
	onFinish: () => void;
}

export const MarkupTextTransformer = forwardRef<MarkupTextTransformerRef, IProps>(({
	element, size, layerOffset, stageSize, onChange, onPreview, onFinish,
}, ref) => {
	const rect = useRef<Konva.Rect>(null);
	const transformer = useRef<Konva.Transformer>(null);
	const handleBubbling = useHandleBubbling(true);
	const [transforming, setTransforming] = useState(false);
	const dragging = useRef(false);
	const cursorEvents = cursorStylesEvents();
	const radians = (element.rotation || 0) * Math.PI / 180;
	const width = size.width * (element.scaleX ?? 1);
	const height = size.height * (element.scaleY ?? 1);
	const anchorIsVisible = (anchorY: number) => {
		const x = element.x + layerOffset.x + Math.cos(radians) * width / 2 - Math.sin(radians) * anchorY;
		const y = element.y + layerOffset.y + Math.sin(radians) * width / 2 + Math.cos(radians) * anchorY;
		return x >= 5 && x <= stageSize.width - 5 && y >= 5 && y <= stageSize.height - 5;
	};
	const useBottomAnchor = !anchorIsVisible(-56) && anchorIsVisible(height + 56);
	const [rotateBelow, setRotateBelow] = useState(useBottomAnchor);

	useEffect(() => {
		transformer.current.nodes([rect.current]);
		transformer.current.getLayer().batchDraw();
	}, []);

	useEffect(() => {
		if (!transforming) setRotateBelow(useBottomAnchor);
	}, [useBottomAnchor, transforming]);

	const oppositeCorner = (rotation: number, scaledWidth: number, scaledHeight: number) => {
		const angle = rotation * Math.PI / 180;
		return {
			x: scaledWidth * Math.cos(angle) - scaledHeight * Math.sin(angle),
			y: scaledWidth * Math.sin(angle) + scaledHeight * Math.cos(angle),
		};
	};
	// Flip the proxy rectangle so the rotation handle stays inside the stage near its top edge.
	const offset = rotateBelow
		? oppositeCorner(element.rotation || 0, size.width * (element.scaleX ?? 1), size.height * (element.scaleY ?? 1))
		: { x: 0, y: 0 };
	useImperativeHandle(ref, () => ({
		setPosition: ({ x, y }) => {
			rect.current.position({ x: x + offset.x, y: y + offset.y });
			rect.current.getLayer().batchDraw();
		},
	}), [offset.x, offset.y]);
	const getTransform = () => {
		const node = rect.current;
		const rotation = node.rotation() - (rotateBelow ? 180 : 0);
		const nodeOffset = rotateBelow
			? oppositeCorner(rotation, node.width() * node.scaleX(), node.height() * node.scaleY())
			: { x: 0, y: 0 };
		return { x: node.x() - nodeOffset.x, y: node.y() - nodeOffset.y, rotation };
	};
	const previewTransform = () => onPreview(getTransform());
	useEffect(() => {
		const back = transformer.current.findOne('.back');
		// The back moves the rectangle before the rectangle receives its first dragmove.
		back.on('dragmove.textEditorPreview', previewTransform);
		return () => {
			back.off('dragmove.textEditorPreview');
		};
	}, [onPreview, rotateBelow]);
	const finishTransform = () => {
		onChange(getTransform());
		setTransforming(false);
		onFinish();
	};

	const handleTransformerMouseMove = (event: Konva.KonvaEventObject<MouseEvent>) => {
		if (!dragging.current && isTransformerBack(event)) setCursor(event, 'move');
	};
	const handleTransformerMouseLeave = (event: Konva.KonvaEventObject<MouseEvent>) => {
		if (!dragging.current) setCursor(event, 'default');
	};
	const handleTransformerMouseDown = (event: Konva.KonvaEventObject<MouseEvent>) => {
		handleBubbling.onMouseDown(event);
		if (isTransformerBack(event)) setCursor(event, 'grabbing');
	};
	const handleTransformerMouseUp = (event: Konva.KonvaEventObject<MouseEvent>) => {
		if (isTransformerBack(event)) setCursor(event, 'move');
		onFinish();
	};

	return (
		<>
			<Rect
				ref={rect}
				name={TEXT_EDITOR_TRANSFORMER_NAME}
				x={element.x + offset.x}
				y={element.y + offset.y}
				width={size.width}
				height={size.height}
				scaleX={element.scaleX}
				scaleY={element.scaleY}
				rotation={(element.rotation || 0) + (rotateBelow ? 180 : 0)}
				fill="transparent"
				draggable
				onDragStart={(event) => {
					dragging.current = true;
					setCursor(event, 'grabbing');
					setTransforming(true);
				}}
				onDragMove={previewTransform}
				onDragEnd={(event) => {
					dragging.current = false;
					setCursor(event, 'move');
					finishTransform();
				}}
				onTransformStart={() => setTransforming(true)}
				onTransform={previewTransform}
				onTransformEnd={finishTransform}
				{...cursorEvents}
				onMouseDown={(event) => {
					handleBubbling.onMouseDown(event);
					cursorEvents.onMouseDown(event);
				}}
				onTouchStart={handleBubbling.onTouchStart}
			/>
			<Transformer
				ref={transformer}
				name={TEXT_EDITOR_TRANSFORMER_NAME}
				resizeEnabled={false}
				shouldOverdrawWholeArea
				padding={6}
				{...handleBubbling}
				onMouseDown={handleTransformerMouseDown}
				onMouseMove={handleTransformerMouseMove}
				onMouseLeave={handleTransformerMouseLeave}
				onMouseUp={handleTransformerMouseUp}
				onTouchEnd={onFinish}
			/>
		</>
	);
});
