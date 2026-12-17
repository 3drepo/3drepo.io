/**
 *  Copyright (C) 2019 3D Repo Ltd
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
import { useEffect } from 'react';
import Konva from 'konva';
import { MODES } from '../../../markupStage/markupStage.helpers';

interface IProps {
	selected: string;
	mode: string;
	stage: Konva.Stage;
	layer: Konva.Layer;
	disabled?: boolean;
	onStartText: (position: { x: number, y: number }) => void;
}

export const TypingHandler = ({ selected, mode, stage, layer, disabled, onStartText }: IProps) => {
	useEffect(() => {
		if (!stage || !layer || disabled || mode !== MODES.TEXT || selected) return;

		const handleClick = () => {
			const position = stage.getPointerPosition();
			if (position) {
				onStartText({ x: position.x - layer.x(), y: position.y - layer.y() });
			}
		};
		stage.on('click touchstart', handleClick);
		return () => {
			stage.off('click touchstart', handleClick);
		};
	}, [mode, stage, layer, disabled, selected, onStartText]);

	return null;
};
