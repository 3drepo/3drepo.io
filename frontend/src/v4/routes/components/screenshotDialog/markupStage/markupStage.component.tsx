/**
 *  Copyright (C) 2024 3D Repo Ltd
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

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WindowEventListener } from '@/v4/helpers/windowEventListener';
import { Layer } from 'react-konva';
import { ceil, isEqual } from 'lodash';

import { IFontSize, IShapeType, IMode, IStrokeWidth, ICalloutType } from '@components/shared/modalsDispatcher/templates/imagesModal/imageMarkup/imageMarkup.types';
import { useDispatch, useSelector } from 'react-redux';
import { CanvasHistoryActions, selectCanvasElements } from '@/v4/modules/canvasHistory';
import { batchGroupBy, fontSizeGroup } from '@/v4/modules/canvasHistory/canvasHistory.helpers';
import { withViewer } from '@/v4/services/viewer/viewer';
import { COLOR } from '@/v4/styles';
import { downloadAuthUrl } from '@/v5/helpers/download.helper';
import { renderWhenTrue } from '../../../../helpers/rendering';
import { DrawingAction } from '../components/drawingAction/drawingAction.component';
import { Erasing } from '../components/drawingAction/erasingAction/erasingAction.component';
import { Shape } from '../components/shape/shape.component';
import { SHAPE_TYPES } from '../components/shape/shape.constants';
import { TextNode } from '../components/textNode/textNode.component';
import { getEditorPositionStyle, MarkupTextDraft, MarkupTextEditor } from '../components/editableText/markupTextEditor.component';
import { MarkupTextTransformer, TEXT_EDITOR_TRANSFORMER_NAME } from '../components/editableText/markupTextTransformer.component';
import { TypingHandler } from '../components/drawingAction/typingAction/typingHandler.component';
import { Indicator } from '../components/drawingAction/indicator/indicator.component';
import { getNewDrawnLine, getNewShape, getNewText, ELEMENT_TYPES, MODES, PRESERVE_TEXT_EDIT_ATTRIBUTE } from './markupStage.helpers';
import { Stage, StageContainer } from './markupStage.styles';

declare const Konva;

export type MarkupRefObject = {
	getScreenshot: () => Promise<string>,
	clearCanvas: () => void,
}
type MarkupStageProps = {
	sourceImage: string;
	disabled?: boolean;
	sizes: { height: number, width: number };
	onScaleStage?: (image) => void
	markupRef: React.MutableRefObject<MarkupRefObject>,
	activeShape: IShapeType | ICalloutType,
	color: string,
	selectedObjectName: string,
	strokeWidth: IStrokeWidth,
	mode: IMode,
	fontSize: IFontSize,
	onSelectedObjectNameChange: (name: string) => void,
	onModeChange: (mode: IMode) => void,
	onCursorChange?: (cursor: 'crosshair' | 'default') => void,
}
interface IProps extends MarkupStageProps {
	viewer: any;
}
const BaseMarkupStage = ({
	sourceImage,
	disabled,
	sizes,
	onScaleStage,
	markupRef,
	activeShape,
	color,
	selectedObjectName,
	strokeWidth,
	mode,
	fontSize,
	onSelectedObjectNameChange: onSelectedObjectNameChange2,
	onModeChange,
	onCursorChange,
}: IProps) => {
	const dispatch = useDispatch();
	const canvasElements = useSelector(selectCanvasElements);

	const imageLayerRef = useRef<any>(null);
	const layerRef = useRef<any>(null);
	const drawingLayerRef = useRef<any>(null);
	const stageRef = useRef<any>(null);
	const lastImageCanvasWidthRef = useRef<any>(null);
	const previousModeRef = useRef<IMode>(mode);
	const [textDraft, setTextDraft] = useState<MarkupTextDraft>(null);
	const textDraftRef = useRef<MarkupTextDraft>(null);
	const textInputRef = useRef<HTMLDivElement>(null);
	// The version of the text being edited that was last saved to the undo history.
	const recordedTextRef = useRef<MarkupTextDraft>(undefined);
	const [textEditorSize, setTextEditorSize] = useState({ width: 40, height: 20 });

	const isErasing = mode === MODES.ERASER;
	const isDrawingMode = mode === MODES.BRUSH || isErasing;

	const onSelectedObjectNameChange = useCallback((name: string) => {
		onSelectedObjectNameChange2(name);
	}, [onSelectedObjectNameChange2]);

	const addElement = useCallback((element) => dispatch(CanvasHistoryActions.add(element)), [dispatch]);
	const updateElement = useCallback((elementName, property) => {
		dispatch(CanvasHistoryActions.update(elementName, property));
	}, [dispatch]);
	const removeElement = useCallback((elementName) => dispatch(CanvasHistoryActions.remove(elementName)), [dispatch]);
	const clearHistory = useCallback(() => dispatch(CanvasHistoryActions.clearHistory()), [dispatch]);
	const initHistory = useCallback(() => dispatch(CanvasHistoryActions.initHistory()), [dispatch]);

	const setDraft = useCallback((draft: MarkupTextDraft) => {
		textDraftRef.current = draft;
		setTextDraft(draft);
	}, []);

	const recordText = useCallback((draft: MarkupTextDraft) => {
		const recorded = recordedTextRef.current;
		if (!draft.text.trim() || isEqual(recorded, draft)) return;
		if (recorded) {
			updateElement(draft.name, draft);
		} else {
			addElement(draft);
		}
		recordedTextRef.current = draft;
	}, [addElement, updateElement]);

	const commitText = useCallback(() => {
		const draft = textDraftRef.current;
		if (!draft) return;
		if (!draft.text.trim()) {
			if (recordedTextRef.current) removeElement(draft.name);
			onSelectedObjectNameChange('');
		} else {
			recordText(draft);
		}
		setDraft(null);
	}, [recordText, removeElement, onSelectedObjectNameChange, setDraft]);
	const commitTextRef = useRef(commitText);
	commitTextRef.current = commitText;

	const beginTextEdit = useCallback((element: MarkupTextDraft) => {
		commitText();
		recordedTextRef.current = undefined;
		setDraft({ ...element });
		onSelectedObjectNameChange(element.name);
	}, [commitText, onSelectedObjectNameChange, setDraft]);

	const updateTextDraft = useCallback((changes: Partial<MarkupTextDraft>) => {
		if (!textDraftRef.current) return;
		const draft = { ...textDraftRef.current, ...changes };
		setDraft(draft);
		// Consecutive typing is grouped into a single undo step.
		if ('text' in changes) batchGroupBy.start(`typing-${draft.name}`);
		if ('fontSize' in changes) batchGroupBy.start(fontSizeGroup(draft.name, draft.fontSize));
		recordText(draft);
		batchGroupBy.end();
	}, [recordText, setDraft]);

	const previewTextDraft = useCallback((changes: Partial<MarkupTextDraft>) => {
		if (!textDraftRef.current) return;
		textDraftRef.current = { ...textDraftRef.current, ...changes };
		const editor = textInputRef.current?.parentElement;
		if (editor) {
			const layerOffset = { x: layerRef.current?.x() || 0, y: layerRef.current?.y() || 0 };
			Object.assign(editor.style, getEditorPositionStyle(textDraftRef.current, layerOffset));
		}
	}, []);

	const handleTextEditorCommit = useCallback((event?: MouseEvent | TouchEvent) => {
		const stage = stageRef.current;
		if (event?.target instanceof Element && event.target.closest(`[${PRESERVE_TEXT_EDIT_ATTRIBUTE}]`)) return;
		if (event && stage?.container().contains(event.target)) {
			const pointer = stage.getPointerPosition();
			const target = pointer && stage.getIntersection(pointer);
			if (target?.findAncestor(`.${TEXT_EDITOR_TRANSFORMER_NAME}`, true)) return;
		}
		commitText();
		// Committed text can't be edited, so it shouldn't stay selected (movable) either.
		onSelectedObjectNameChange('');
	}, [commitText, onSelectedObjectNameChange]);

	const focusTextEditor = useCallback(() => textInputRef.current?.focus(), []);

	useEffect(() => {
		if (!textDraftRef.current) return;
		updateTextDraft({ color });
		focusTextEditor();
	}, [color]);

	useEffect(() => {
		if (!textDraftRef.current) return;
		// The committed text wraps at this width, so measure it at the new size.
		const input = textInputRef.current;
		input.style.fontSize = `${fontSize}px`;
		updateTextDraft({ fontSize, width: input.offsetWidth });
		focusTextEditor();
	}, [fontSize]);

	// Keeps the text being edited in step with undo and redo.
	useEffect(() => {
		const draft = textDraftRef.current;
		if (!draft) return;
		focusTextEditor();
		const stored = canvasElements.find((element) => element.name === draft.name);
		if (stored === recordedTextRef.current) return;
		recordedTextRef.current = stored;
		if (!stored) {
			setDraft(null);
			onSelectedObjectNameChange('');
		} else if (!isEqual(stored, draft)) {
			setDraft(stored);
		}
	}, [canvasElements]);

	const clearCanvas = useCallback(() => {
		if (!layerRef.current || !drawingLayerRef.current || !stageRef.current) {
			return;
		}

		layerRef.current.clear();
		drawingLayerRef.current.clear();
		stageRef.current.clearCache();
		layerRef.current.clearCache();
		drawingLayerRef.current.clearCache();
		layerRef.current.destroyChildren();
		drawingLayerRef.current.destroyChildren();
		setDraft(null);

		// init before clear - it's on puporse because of library's bug;
		// the library doesn't clear current state, only past and future
		// and then call again init to allow to undo
		initHistory();
		clearHistory();
		initHistory();
	}, [clearHistory, initHistory, setDraft]);

	const getScreenshot = useCallback(async () => {
		return stageRef.current.toDataURL();
	}, []);

	const scaleStage = useCallback((image) => {
		onScaleStage?.(image)
		if (lastImageCanvasWidthRef.current) {
			const x = (imageLayerRef.current.canvas.width - lastImageCanvasWidthRef.current) / 2;

			layerRef.current.setAttrs({ x });
			drawingLayerRef.current.setAttrs({ x });
		} else {
			lastImageCanvasWidthRef.current = imageLayerRef.current.canvas.width;
		}
	}, [onScaleStage]);

	const handleStageMouseDown = useCallback(() => {
		commitText();
		if (Boolean(selectedObjectName)) {
			onSelectedObjectNameChange('');
		}
	}, [commitText, onSelectedObjectNameChange, selectedObjectName]);

	const startText = useCallback((position: { x: number, y: number }) => {
		const newText = getNewText(color, fontSize, { ...position, y: position.y + 1 }, '');
		beginTextEdit(newText);
	}, [beginTextEdit, color, fontSize]);

	const addNewText = useCallback((position, text: string, width?: number, updateState: boolean = true) => {
		if (!selectedObjectName) {
			position.y = position.y + 1;
			const newText = getNewText(color, fontSize, position, text, ceil(width));
			addElement(newText);

			if (updateState) {
				onSelectedObjectNameChange(newText.name);
				onModeChange(MODES.TEXT);
			}

			onCursorChange?.('crosshair');
		}
	}, [addElement, color, fontSize, onCursorChange, onModeChange, onSelectedObjectNameChange, selectedObjectName]);

	const addNewShape = useCallback((figure, { attrs }, updateState: boolean = true) => {
		if (!selectedObjectName) {
			const correctCircle = figure === SHAPE_TYPES.CIRCLE && attrs.radius > 1;
			const correctTriangle = figure === SHAPE_TYPES.TRIANGLE && attrs.radius > 1;
			const correctRectangle =
				figure === SHAPE_TYPES.RECTANGLE && (Math.abs(attrs.height) > 1 || Math.abs(attrs.width) > 1);
			const correctLineShape = [SHAPE_TYPES.LINE, SHAPE_TYPES.ARROW]
					.includes(figure) && attrs.points && attrs.points.length;
			const correctCustomShape = [SHAPE_TYPES.CLOUD]
					.includes(figure) && (Math.abs(attrs.scaleX) > 0 || Math.abs(attrs.scaleY) > 0);

			if (correctCircle || correctTriangle || correctRectangle || correctLineShape || correctCustomShape) {
				const newShape = getNewShape(figure, color, attrs);
				const selectedName = newShape.name;
				addElement(newShape);
				if (updateState) {
					onSelectedObjectNameChange(selectedName);
				}
			}

			onCursorChange?.('crosshair');
		}
	}, [addElement, color, onCursorChange, onSelectedObjectNameChange, selectedObjectName]);

	const addNewDrawnLine = useCallback((line, type, updateState: boolean = true) => {
		if (!selectedObjectName) {
			const newLine = getNewDrawnLine(line.attrs, isErasing ? COLOR.WHITE : color, type);
			const selectedName = isErasing ? '' : newLine.name;
			addElement(newLine);

			if (updateState) {
				onSelectedObjectNameChange(selectedName);
				if (type !== MODES.POLYGON) {
					onModeChange(isErasing ? mode : MODES.BRUSH);
				} else {
					onModeChange(MODES.POLYGON);
				}
			}
		}
	}, [addElement, color, isErasing, mode, onModeChange, onSelectedObjectNameChange, selectedObjectName]);

	const handleResize = useCallback(() => {
		const backgroundImage = imageLayerRef.current?.children[0];
		if (backgroundImage) {
			scaleStage(backgroundImage);
		}
	}, [scaleStage]);

	const canvasObjects = useMemo(() => canvasElements.map((element, index) => {
		if (textDraft?.name === element.name) return null;
		const isSelected = selectedObjectName === element.name;
		const commonProps = {
			element,
			isSelected,
			handleChange: (newAttrs) => updateElement(newAttrs.name, newAttrs),
		};

		if (element.type === ELEMENT_TYPES.TEXT) {
			return (
				<TextNode
					key={index}
					{...commonProps}
				/>
			);
		}

		return (<Shape key={index} {...commonProps} />);
	}), [canvasElements, selectedObjectName, updateElement, textDraft?.name]);

	useEffect(() => {
		const imageObj = new Image();

		imageObj.onload = () => {
			if (!imageLayerRef.current) {
				return;
			}

			const image = new Konva.Image({ image: imageObj, name: 'backgroundImage' });
			scaleStage(image);

			imageLayerRef.current.destroyChildren();
			imageLayerRef.current.add(image);
			imageLayerRef.current.batchDraw();
			lastImageCanvasWidthRef.current = imageLayerRef.current.canvas.width;

			markupRef.current = {
				getScreenshot,
				clearCanvas,
			};
		};

		const loadImage = async () => {
			imageObj.src = await downloadAuthUrl(sourceImage);
		};

		loadImage();
	}, [markupRef,  sourceImage]);

	useEffect(() => {
		const  onKeyUp = (e) => {
			if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.closest('[contenteditable="true"]'))) {
				if (e.key === 'Escape') {
					commitText();
					onSelectedObjectNameChange('');
				}
				return;
			}
			if (selectedObjectName && (e.key === 'Backspace' || e.key === 'Delete')) {
				removeElement(selectedObjectName);
				onSelectedObjectNameChange('');
			}

			if (e.key === 'Escape' && selectedObjectName) {
				onSelectedObjectNameChange('');
			}
		};

		document.addEventListener('keyup', onKeyUp);
		return () => document.removeEventListener('keyup', onKeyUp);
	}, [selectedObjectName, commitText, onSelectedObjectNameChange, removeElement]);

	useEffect(() => {
		if (textDraft && (selectedObjectName !== textDraft.name || mode !== MODES.TEXT || disabled)) {
			commitText();
		}
	}, [textDraft, selectedObjectName, mode, disabled, commitText]);

	useEffect(() => {
		if (layerRef.current) {
			clearCanvas();
		}

		return () => {
			if (layerRef.current) {
				clearCanvas();
			}
		};
	}, [clearCanvas]);

	useEffect(() => {
		markupRef.current = {
			getScreenshot,
			clearCanvas,
		};
	}, [clearCanvas, getScreenshot, markupRef]);

	useEffect(() => {
		if (mode === MODES.SHAPE && previousModeRef.current !== MODES.SHAPE) {
			onCursorChange?.('crosshair');
		}
		previousModeRef.current = mode;
	}, [mode, onCursorChange]);

	const renderIndicator = renderWhenTrue(() => (
		<Indicator color={color} size={strokeWidth} isEraser={isErasing} />
	));

	const renderErasing = renderWhenTrue(() => (
		<Erasing
			height={sizes.height}
			width={sizes.width}
			size={strokeWidth}
			mode={mode}
			layer={layerRef}
			stage={stageRef.current}
		/>
	));

	const renderDrawingHandler = renderWhenTrue(() => (
		<DrawingAction
			height={sizes.height}
			width={sizes.width}
			size={strokeWidth}
			textSize={fontSize}
			color={color}
			mode={mode}
			layer={drawingLayerRef}
			stage={stageRef.current}
			handleNewDrawnLine={addNewDrawnLine}
			handleNewDrawnShape={addNewShape}
			handleNewText={addNewText}
			selected={selectedObjectName}
			activeShape={activeShape}
			disabled={disabled}
		/>
	));

	const renderTypingHandler = renderWhenTrue(() => (
		<TypingHandler
			mode={mode}
			stage={stageRef.current}
			layer={layerRef.current}
			disabled={disabled}
			onStartText={startText}
			selected={selectedObjectName}
		/>
	));

	return (
		<StageContainer height={sizes.height} width={sizes.width}>
			<WindowEventListener event='resize' onEventTriggered={handleResize} />
			{renderIndicator(!disabled && isDrawingMode && !selectedObjectName)}
			<Stage
				id="stage"
				ref={stageRef}
				height={sizes.height}
				width={sizes.width}
				onMouseDown={handleStageMouseDown}
				onTouchStart={handleStageMouseDown}
			>
				<Layer ref={imageLayerRef} />
				<Layer ref={layerRef}>
					{canvasObjects}
					{textDraft && (
						<MarkupTextTransformer
							element={textDraft}
							size={textEditorSize}
							layerOffset={{ x: layerRef.current?.x() || 0, y: layerRef.current?.y() || 0 }}
							stageSize={sizes}
							onChange={updateTextDraft}
							onPreview={previewTextDraft}
							onFinish={focusTextEditor}
						/>
					)}
					{renderErasing(isErasing)}
				</Layer>
				<Layer ref={drawingLayerRef} />
			</Stage>
			{renderDrawingHandler(stageRef.current)}
			{renderTypingHandler(stageRef.current)}
			{textDraft && (
				<MarkupTextEditor
					key={textDraft.name}
					element={textDraft}
					layerOffset={{ x: layerRef.current?.x() || 0, y: layerRef.current?.y() || 0 }}
					maxWidth={sizes.width - textDraft.x - (layerRef.current?.x() || 0)}
					inputRef={textInputRef}
					onResize={setTextEditorSize}
					onChange={updateTextDraft}
					onCommit={handleTextEditorCommit}
				/>
			)}
		</StageContainer>
	);
};

export const MarkupStage = withViewer(memo(BaseMarkupStage)) as (props: MarkupStageProps) => any;
