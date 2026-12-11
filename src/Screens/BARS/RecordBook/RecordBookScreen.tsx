import React, {Fragment, useRef, useState} from "react";
import {
    FlatList,
    ScrollView,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
    useWindowDimensions,
} from "react-native";
import {useTheme} from "react-native-paper";
import LoadingScreen from "../../LoadingScreen/LoadingScreen";
import {BARSRecordBookDiscipline, BARSRecordBookSemester} from "../../../API/DataTypes";
import {MarkToColor, withOpacity, CustomTheme} from "../../../Themes/Themes";
import {useSelector} from "react-redux";
import {RootState} from "../../../API/Redux/Store";
import DrawerHeader from "../../CommonComponents/DrawerHeader";
import FetchFailed from "../../CommonComponents/FetchFailed";
import OfflineDataNotification from "../../CommonComponents/OfflineDataNotification";
import {useNavigation} from "@react-navigation/native";
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import BARSAPI from "../../../Common/Globals";
import {AD_PLACEMENTS, useAds} from "../../../Ads/AdsProvider";
import StickyBannerSlot from "../../../Ads/StickyBannerSlot";

const DisciplineTypeToText = (type: 'MARK_TEST' | 'NO_MARK_TEST' | 'EXAM') => {
    switch (type){
        case "EXAM": return 'Экзамен'
        case "MARK_TEST": return 'Зачёт с оценкой'
        case "NO_MARK_TEST": return 'Зачёт без оценки'
    }
}

const SemSelector: React.FC<{sems: BARSRecordBookSemester[], selectedIndex: number, onSelect:(index: number)=>void}> =
    (props)=>{
    const {colors} = useTheme<CustomTheme>()
    const {width, fontScale} = useWindowDimensions();
    const selectorHeight = Math.max(48, Math.ceil(40 * Math.min(fontScale, 1.6)));
    const list = useRef<React.ComponentRef<typeof ScrollView>>(null);
    const scrolledToSelection = useRef(false);
    return (
        <View style={{marginVertical: 10, width: '100%'}}>
            <ScrollView
                ref={list}
                style={{flexGrow: 0}}
                horizontal
                onContentSizeChange={contentWidth => {
                    if (!scrolledToSelection.current && contentWidth > width && props.selectedIndex === props.sems.length - 1) {
                        scrolledToSelection.current = true;
                        list.current?.scrollToEnd({animated: false});
                    }
                }}
                contentContainerStyle={{flexGrow: 1, justifyContent: 'center', paddingHorizontal: 10, gap: 10}}>
                {props.sems.map((item, index) => {
                    const selected = props.selectedIndex === index;
                    return (
                        <TouchableOpacity key={item.semesterIndex}
                            accessibilityRole="button" accessibilityState={{selected}}
                            onPress={() => props.onSelect(index)}
                            style={[Styles.semBtn, {
                                minWidth: Math.max(100, width * .25),
                                maxWidth: width - 20,
                                minHeight: selectorHeight,
                                backgroundColor: selected ? colors.highlight : colors.primary,
                            }]}>
                            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                                style={{textAlign: 'center', fontWeight: '600', color: selected ? colors.text : withOpacity(colors.text, 60)}}>
                                {item.name}</Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>
        </View>
    )
}

const SemCell: React.FC<{item: BARSRecordBookDiscipline, markColumnWidth?: number}> =
    (props) =>{
    const {colors} = useTheme<CustomTheme>()
    const {dark} = useTheme()
    let typeColor : string
    let _type = DisciplineTypeToText(props.item.type)
    if (_type.includes('Зачёт без оценки')) typeColor = colors.accent
    else if (_type.includes('Зачёт с оценкой')) typeColor = colors.warning
    else typeColor = colors.error
    const mark = props.item.mark.includes('Перезачет') ? 'Перезачёт' : props.item.mark;
    const stacked = props.markColumnWidth === undefined;

    return (
        <View style={[Styles.semCellView, stacked && Styles.stackedCell, {backgroundColor: colors.surface}]}>
            <View style={[Styles.infoWrapper, stacked && {flex: 0}, {backgroundColor: colors.primary}]}>
                <View style={Styles.headView}>
                    <Text
                        style={[Styles.typeLabel, {color: withOpacity(typeColor, 80)}]}>
                        {_type}
                    </Text>
                    <Text
                        numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                        style={[Styles.dateLabel, {color: withOpacity(colors.text, 80)}]}>
                        {props.item.date}
                    </Text>
                </View>
                <View style={Styles.bottomWrapper}>
                    <View style={[Styles.disciplineView, {backgroundColor: colors.surface}]}>
                        <Text
                            style={{padding: 6, width: '100%', color: colors.text, textAlign: 'center'}}>
                            {props.item.name}
                        </Text>
                    </View>
                    <Text
                        style={{maxWidth: '100%', marginVertical: 5, paddingHorizontal: 4, color: colors.textUnderline, textAlign: 'center'}}>
                        {props.item.teacher.name}
                    </Text>
                </View>
            </View>
            <View style={[Styles.markWrapper, stacked ? Styles.stackedMark : {width: props.markColumnWidth}]}>
                <View style={[Styles.markView, stacked && Styles.stackedMarkView, {backgroundColor: MarkToColor(mark, dark)}]}>
                    <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.65}
                        style={{width: '100%', padding: 4, color: colors.text, fontSize: 14, fontWeight: 'bold', textAlign: 'center'}}>
                        {mark}
                    </Text>
                </View>
                <Text
                    numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}
                    style={[Styles.workload, stacked && Styles.stackedWorkload, {color: withOpacity(colors.text, 80)}]}>
                    {props.item.weirdValue}
                </Text>
            </View>
        </View>
    )
}

const RecordBookScreen: React.FC = () => {
    const navigation = useNavigation();
    const {colors} = useTheme()
    const recordBook = useSelector((state: RootState)=>state.RecordBook)
    const insets = useSafeAreaInsets();
    const {width, fontScale} = useWindowDimensions();
    const cardWidth = (width - insets.left - insets.right) * 0.9;
    const textScale = Math.max(1, fontScale);
    const markColumnWidth = Math.max(cardWidth * 0.24, 72 * textScale);
    const markBelow = cardWidth - markColumnWidth < 150 * textScale;
    const {getStickyReservedHeight} = useAds();
    const stickyReservedHeight = getStickyReservedHeight(AD_PLACEMENTS.recordBook);
    const contentPaddingBottom = 20 + stickyReservedHeight + insets.bottom;
    const [semIndex, setSemIndex] =
        useState(recordBook != null ? recordBook.data == null ? 0
            : recordBook.data.length -1 : 0
        )

    const onLoad = (offline: boolean) => (
        <Fragment>
            <SemSelector
                selectedIndex={semIndex}
                onSelect={setSemIndex}
                sems={recordBook.data!}/>
            <FlatList
                style={{flex: 1, width: '100%'}}
                contentContainerStyle={{paddingHorizontal: '5%', paddingBottom: contentPaddingBottom}}
                ItemSeparatorComponent={()=><View style={{height: 10}}/>}
                data={recordBook.data![semIndex]?.tests??[]}
                renderItem={({item}) => <SemCell item={item} markColumnWidth={markBelow ? undefined : markColumnWidth}/>}
                ListHeaderComponent={
                    <Fragment>
                        {offline ? <View style={{alignItems: 'center', marginBottom: 20, justifyContent: 'center'}}>
                            <OfflineDataNotification onRetry={() => { void BARSAPI.RetryDataSection('recordBook') }}/>
                        </View>: null}
                    </Fragment>
                }
            />
        </Fragment>
    )

    const renderSwitch = () => {
        switch (recordBook.status){
            case "LOADING": return <LoadingScreen progressKey={'bars-section:recordBook'} fallbackLabel={'Загрузка зачётной книжки...'}/>
            case "FAILED": return <FetchFailed onRetry={() => { void BARSAPI.RetryDataSection('recordBook') }}/>
            case "OFFLINE":
            case "LOADED": return onLoad(recordBook.status == 'OFFLINE')
        }
    }

    return(
        <Fragment>
            <SafeAreaView edges={['left', 'right', 'bottom']} style={[Styles.main, {backgroundColor: colors.background}]}>
                <DrawerHeader navigation={navigation} title={'Зачётная книжка'}/>
                {renderSwitch()}
                {(recordBook.status === 'OFFLINE' || recordBook.status === 'LOADED') ? (
                    <StickyBannerSlot placement={AD_PLACEMENTS.recordBook}/>
                ) : null}
            </SafeAreaView>
        </Fragment>
    )
}





export default RecordBookScreen


const Styles = StyleSheet.create({
    main:{
        justifyContent: 'flex-start',
        flex: 1,
        alignItems: 'center'
    },
    semCellView:{
        width: '100%',
        flexDirection: 'row',
        alignItems: 'stretch',
        minHeight: 60,
        borderRadius: 5,
    },
    stackedCell:{flexDirection: 'column'},
    infoWrapper:{
        flex: 1,
        minWidth: 0,
        alignItems: 'center',
        marginVertical: 5,
        borderRadius: 5
    },
    headView:{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'baseline',
        width: '100%',
        paddingHorizontal: 4,
    },
    typeLabel:{
        flexGrow: 1,
        flexShrink: 1,
        paddingVertical: 3,
        fontWeight: 'bold',
    },
    dateLabel:{
        flexShrink: 0,
        maxWidth: '100%',
        marginLeft: 'auto',
        paddingVertical: 3,
    },
    bottomWrapper:{
        width: '100%',
        alignItems :'center'
    },
    disciplineView:{
        width: '95%',
        borderRadius:5,
        alignItems: 'center',
        justifyContent :'center'
    },
    markWrapper:{
        justifyContent: 'space-evenly',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 5,
        paddingHorizontal: 4,
    },
    markView:{
        width: '100%',
        justifyContent: 'center',
        minHeight: 52,
        alignItems: 'center',
        borderRadius: 5,
    },
    stackedMark:{flexDirection: 'row', gap: 8},
    stackedMarkView:{width: 'auto', flex: 1},
    workload:{width: '100%', fontSize: 12, fontWeight: '600', textAlign: 'center'},
    stackedWorkload:{width: 'auto', maxWidth: '45%'},
    semBtn:{
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
    }
})
