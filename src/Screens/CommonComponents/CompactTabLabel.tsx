import React from 'react';
import {Text} from 'react-native';

export default function CompactTabLabel({children, color}: {children: string; color: string}) {
    return (
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
            style={{color, fontSize: 10, fontWeight: '500', textAlign: 'center', flexShrink: 1}}>{children}</Text>
    );
}
