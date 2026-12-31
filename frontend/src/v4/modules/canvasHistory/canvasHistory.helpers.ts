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

import { groupByActionTypes } from 'redux-undo';
import { uuid } from '../../helpers/uuid';

export const fontSizeGroup = (elementName: string, fontSize: number) => `font-size-${elementName}-${fontSize}`;

// A font size change can be followed by a second update with the new text width. Both must be one undo step.
const getFontSizeGroup = ({ elementName, properties }) => {
	if (!properties || Object.keys(properties).join() !== 'fontSize') return null;
	return fontSizeGroup(elementName, properties.fontSize);
};

export const batchGroupBy = {
	_group: null,
	start(group = uuid()) {
		this._group = group;
	},
	end() {
		this._group = null;
	},
	init(rawActions) {
		const defaultGroupBy = groupByActionTypes(rawActions);
		return (action) => this._group || getFontSizeGroup(action) || defaultGroupBy(action);
	}
};
