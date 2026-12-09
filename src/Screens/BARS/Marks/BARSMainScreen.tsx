import React, { useEffect, useState } from "react";
import {
    FlatList,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { AdditionalData, BARSDiscipline, Mark } from "../../../API/DataTypes";
import { AverageScoreToColor, MarkToColor, withOpacity, CustomTheme } from "../../../Themes/Themes";
import { createStackNavigator } from "@react-navigation/stack";
import {useIsFocused} from '@react-navigation/native';
import {useDrawerStatus} from '@react-navigation/drawer';
import DetailedMarksScreen from "./DetailedMarksScreen";
import BARSAPI from "../../../Common/Globals";
import {QuestionnairesRequiredError, UniversityAuthenticationRequiredError} from '../../../Questionnaires/QuestionnaireErrors';
import { useSelector } from "react-redux";
import { RootState, Store } from "../../../API/Redux/Store";
import DrawerHeader from "../../CommonComponents/DrawerHeader";
import { useTheme } from "react-native-paper";
import ScheduleScreen from "../../Schedule/ScheduleScreen";
import LoadingScreen from "../../LoadingScreen/LoadingScreen";
import FetchFailed from "../../CommonComponents/FetchFailed";
import Moment from "moment";
import OfflineDataNotification from "../../CommonComponents/OfflineDataNotification";
import parse from "node-html-parser";
import { updateAdditionalData } from "../../../API/Redux/Slices";
import { SafeAreaView } from 'react-native-safe-area-context';
import {useDeferredInlineAd} from "../../../Ads/useDeferredInlineAd";
import {YANDEX_INLINE_AD_PLACEMENTS} from "../../../Ads/AdPlacements";
import {useStoreReviewPrompt} from '../../../Reviews/StoreReview';

import {getDisciplineStatus, getStudyWeekLabel, type AcademicPhase, type AcademicStatus} from "../../../API/AcademicStatus";
import {useAcademicStatus} from "../useAcademicStatus";

const Stack = createStackNavigator()
const phaseLabels: Record<AcademicPhase, string> = {
    creditWeek: 'Зачётная неделя', session: 'Сессия', sessionEnded: 'Сессия завершилась',
}
const disciplineStatusLabels = {
    consent: 'Предоставлено согласие на получение оценки ПА!',
    passed: 'ДИСЦИПЛИНА СДАНА',
    allKms: 'Все КМ сданы',
    debt: 'Долг!',
}

let finalMarkAvailabilityCounter = 0

const CheckFinalMarkAvailability = async (id: string | undefined): Promise<string> => {
    try {
        const response = await BARSAPI.FetchUniversity(`https://bars.mpei.ru/bars_web/ST_Study/Student_SemesterSheet/ModalEditSemesterExamAuto?uip=27&ssID=${id}`, {
            method: 'GET',
            headers: BARSAPI.GetBARSCommonHeaders(),
            credentials: 'include',
        })
        const text = await response.text()
        const examAutoPageStrongElements = parse(text).querySelectorAll('strong')

        for (let element of examAutoPageStrongElements) {
            if (element.toString().includes('согласия не выполнены')) {
                console.log('FinalMarkAvailability checked: conditions are not met.')
                return 'NO CONDITIONS'
            }
        }
        console.log('FinalMarkAvailability checked: conditions - OK!')
        const examAutoPageSpanElements = parse(text).querySelectorAll('span')
        let finalDate = 'NO DATE'
        for (let spanElement of examAutoPageSpanElements) {
            if (spanElement.toString().includes('может быть предоставлено до')) {
                finalDate = spanElement.toString().split('до ')[1].split('включительно')[0].trim()
                console.log('FinalDate = ' + finalDate)
                return finalDate
            }
        }
        return finalDate
    } catch (e:any) {
        if (e instanceof QuestionnairesRequiredError || e instanceof UniversityAuthenticationRequiredError) throw e
        console.warn('CheckFinalMarkAvailability : ' + e.toString())
        return 'NO CONDITIONS - CHECKING FAILED!'
    }
}

const SortMarksByDate = (marks: Mark[]) => {
    //return  marks.slice().sort((a,b)=> a.mark > b.mark ? 1 : a.mark == b.mark ? 0 : -1);
    // @ts-expect-error
    return marks.slice().sort((a,b)=>new Moment(a.date, 'DDMMYY') - new Moment(b.date, 'DDMMYY'));
}

export function convertDate(d: string)
{
    const parts = d.split(".");
    return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
}

const Discipline: React.FC<{navigation: any, discipline: BARSDiscipline, academic: AcademicStatus}> =
    (props) => {
    const marks = useSelector((state: RootState)=>state.MarkTable)
    const {colors} = useTheme<CustomTheme>()
    const {dark} = useTheme()
    const results = props.discipline.resultMarks
    const lastMark = results[results.length - 1]?.mark
    const mainMark = lastMark && lastMark !== '-' ? lastMark : props.discipline.sredBall || '-'
    const [autoMarkMessage, setAutoMarkMessage] = useState('')
    const status = getDisciplineStatus(props.discipline, props.academic)
    const statusLabel = status?.kind === 'deadline' ? 'Сдать до ' + status.date
        : status && disciplineStatusLabels[status.kind]
    const statusColor = status?.kind === 'debt' ? colors.error
        : status?.kind === 'deadline' ? (status.near ? colors.warning : colors.text)
        : colors.accent
    const type = props.discipline.debt ? 'Долг' : props.discipline.examType
    const typeLabel = type.charAt(0).toUpperCase() + type.slice(1).replace(/[()]/g, '')
    const byCoursework = props.discipline.assessedByCoursework
    const typeColor = type.includes('без оценки') ? colors.accent
        : type.includes('с оценкой') ? colors.warning
        : props.discipline.debt ? colors.highlight : colors.error

    useEffect(() => {
        let cancelled = false
        const checkAvailability = async () => {
            if (marks.status !== "OFFLINE" && !BARSAPI.TestMode && props.discipline.examAutoId && props.discipline.examAutoId !== '0') {
                const finalMarkCheckRes = await CheckFinalMarkAvailability(props.discipline.examAutoId)
                if (cancelled || BARSAPI.LoginState !== 'LOGGED_IN') return
                if (!finalMarkCheckRes.includes('NO CONDITIONS')) {
                    setAutoMarkMessage(finalMarkCheckRes.includes('NO')
                        ? 'Доступно согласие на оценку ПА!'
                        : 'До ' + finalMarkCheckRes + ' доступно согласие на оценку ПА!')
                    finalMarkAvailabilityCounter++
                    let add: AdditionalData = {
                        finalMarkAvailabilityCounter: finalMarkAvailabilityCounter
                    }
                    Store.dispatch(updateAdditionalData({status: "LOADED", data: add}))
                    console.log('FinalMarkAvailability confirmed - text and counter updated accordingly!')
                }
            }
        }
        void checkAvailability().catch(error => {
            if (!(error instanceof QuestionnairesRequiredError) && !(error instanceof UniversityAuthenticationRequiredError)) {
                console.warn('Не удалось проверить доступность согласия на оценку', error)
            }
        })
        return () => { cancelled = true }
    }, [])
        const typeText = <Text numberOfLines={byCoursework ? 1 : 2}
            adjustsFontSizeToFit={byCoursework} minimumFontScale={0.75}
            style={[Styles.assessmentText, byCoursework && Styles.courseworkText, {color: withOpacity(typeColor, 90)}]}>
            {typeLabel}
        </Text>
        return (
            <View style={[Styles.disciplineView, {backgroundColor: colors.surface}]}>
                {/* Левая часть */}
                <View style={Styles.infoWrapper}>
                    {!props.discipline.debt && (autoMarkMessage || statusLabel) && <Text style={[
                        Styles.passUpText,
                        {
                            color: withOpacity(autoMarkMessage ? '#33FFFF' : statusColor, 80),
                            fontWeight: autoMarkMessage ? 'bold' : 'normal',
                        },
                    ]}>
                        {autoMarkMessage || statusLabel}
                    </Text>}

                    <View style={[Styles.disciplineNameView, {backgroundColor: colors.primary}]}>
                        <TouchableOpacity
                            onPress={() =>
                                props.navigation.navigate('detailedMarks', props.discipline)
                            }>
                            <Text
                                style={{color: colors.text}}>
                                {props.discipline.name}
                            </Text>
                        </TouchableOpacity>
                    </View>

                    <View style={Styles.teacherTypeWrapper}>
                        <TouchableOpacity
                            disabled
                            style={[
                                Styles.teacherBtn,
                                {backgroundColor: colors.primary, flex: 1},
                            ]}>
                            <Text
                                style={{color: colors.textUnderline, textAlign: 'center'}}>
                                {props.discipline.teacher.name.length
                                    ? props.discipline.teacher.name?.includes('руководитель')
                                        ? props.discipline.teacher.name.replace(
                                            '(руководитель - ',
                                            '\n(рук.',
                                        )
                                        : props.discipline.teacher.name
                                    : '-'}
                            </Text>
                        </TouchableOpacity>

                        <View
                            style={[
                                Styles.teacherBtn,
                                byCoursework && Styles.courseworkCell,
                                {
                                    flex: 1,
                                    maxWidth: '48%',
                                    backgroundColor: props.discipline.debt
                                        ? MarkToColor(mainMark, dark)
                                        : colors.primary,
                                },
                            ]}>
                            {byCoursework ? <>
                                <View style={Styles.courseworkRow}>{typeText}</View>
                                <View style={[Styles.courseworkRow, Styles.courseworkSeparator, {borderTopColor: withOpacity(colors.text, 30)}]}>
                                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}
                                        style={[Styles.assessmentText, Styles.courseworkText, {color: colors.accent}]}>
                                        по совокупности
                                    </Text>
                                </View>
                            </> : typeText}
                        </View>
                    </View>
                </View>

                {/* Правая часть (балл) */}
                <TouchableOpacity
                    onPress={() => props.navigation.navigate('detailedMarks', props.discipline)}
                    style={Styles.markView}>
                    <Text
                        style={{
                            fontWeight: '600',
                            color: withOpacity(colors.text, 90),
                            // marginBottom: 4,
                        }}>
                        {mainMark.includes(',') ? 'Балл' : 'Итог'}
                    </Text>

                    <View
                        style={[
                            Styles.markColorView,
                            {
                                backgroundColor: withOpacity(
                                    mainMark.includes(',')
                                        ? AverageScoreToColor(mainMark, colors.marks)
                                        : MarkToColor(mainMark, dark),
                                    80,
                                ),
                            },
                        ]}>
                        <Text numberOfLines={mainMark.includes(' ') ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.65}
                            style={[Styles.mainMarkText, {color: withOpacity(colors.text, 90)}]}>
                            {mainMark}
                        </Text>
                    </View>

                    <View style={Styles.markDotsView}>
                        {props.discipline.kms.map((v, i) => (
                            <View
                                key={i}
                                style={[
                                    Styles.markDot,
                                    {
                                        backgroundColor: MarkToColor(
                                            SortMarksByDate(v.marks)[v.marks.length - 1]?.mark ?? '-',
                                            dark,
                                        ),
                                    },
                                ]}
                            />
                        ))}
                    </View>
                </TouchableOpacity>
            </View>
        );

    }

const Body: React.FC<{navigation: any}> = (props)=>{
    const marks = useSelector((state: RootState)=>state.MarkTable)
    const {colors} = useTheme<CustomTheme>()
    const [refreshing, setRefreshing] = useState(false)
    const focused = useIsFocused();
    const drawerClosed = useDrawerStatus() === 'closed';
    useStoreReviewPrompt(focused && drawerClosed && !refreshing && (marks.status === 'LOADED' || marks.status === 'OFFLINE'));
    const inlineAd = useDeferredInlineAd(YANDEX_INLINE_AD_PLACEMENTS.marks)
    const academic = useAcademicStatus(marks.data)
    const weekLabel = academic.phase ? phaseLabels[academic.phase] : getStudyWeekLabel(BARSAPI.Week)
    const weekColor = academic.phase === 'creditWeek' ? colors.warning
        : academic.phase === 'session' ? colors.error
        : academic.phase === 'sessionEnded' ? colors.accent : colors.text
    useEffect(() => {
        if (marks.status !== "OFFLINE" && !BARSAPI.TestMode) {
            BARSAPI.FetchMarkTable(BARSAPI.CurrentData.availableSemesters?.[0]?.id)
              .then()
              .catch(e=>{
                  console.warn(' useEffect: ' + e.toString())
              })
        }
    }, [])
    switch (marks.status){
        case "FAILED": return <FetchFailed onRetry={() => { void BARSAPI.RetryDataSection('marks') }}/>
        case "OFFLINE":
        case "LOADED":
            return (
            <View ref={inlineAd.viewportRef} collapsable={false} onLayout={inlineAd.onViewportLayout} style={Styles.listWrapper}>
                <FlatList
                    {...inlineAd.scrollProps}
                    refreshing={refreshing}
                    onRefresh={()=>{
                        if(marks.status == 'OFFLINE' || BARSAPI.TestMode) return
                        setRefreshing(true)
                        BARSAPI.FetchMarkTable(BARSAPI.CurrentData.availableSemesters?.[0]?.id)
                            .then(()=>setRefreshing(false))
                            .catch(error => {
                                console.warn('Refresh mark table failed: ' + error)
                                setRefreshing(false)
                            })
                    }}

                    data={BARSAPI.Debts.length ? BARSAPI.Debts.concat(marks.data!.disciplines) : marks.data!.disciplines}
                    renderItem={({item}: {item: BARSDiscipline}) =>
                        <Discipline {...props} discipline={item} academic={academic}/>}
                    ItemSeparatorComponent={()=><View style={{height: 20}}/> }
                    ListHeaderComponent={
                        <View style={{alignItems: 'center', justifyContent: 'center'}}>
                            {marks.status === 'OFFLINE' && <OfflineDataNotification onRetry={() => { void BARSAPI.RetryDataSection('marks') }}/>}
                            {weekLabel && <View style={Styles.weekView}>
                                <Text style={[Styles.weekViewText, {color: weekColor}]}>{weekLabel}</Text>
                            </View>}
                        </View>
                    }
                    ListFooterComponentStyle={{width: '100%', alignSelf: 'stretch'}}
                    ListFooterComponent={
                        <View collapsable={false} style={{width: '100%', alignSelf: 'stretch'}}>
                            {inlineAd.banner}
                            <View style={{height: 20}}/>
                        </View>
                    }
                />
            </View>
        )
        case "LOADING": return <LoadingScreen progressKey={'bars-section:marks'} fallbackLabel={'Получение оценок...'}/>

    }


}

const BARSMainScreen: React.FC<{navigation: any, route: any}> = () => {
    return(
        <Stack.Navigator initialRouteName={'barsMain'} screenOptions={{headerShown: false}}>
            <Stack.Screen name={'barsMain'} component={BARSMarksScreen}/>
            <Stack.Screen name={'detailedMarks'} component={DetailedMarksScreen}/>
            <Stack.Screen name={'scheduleMain'} component={ScheduleScreen}/>
        </Stack.Navigator>
    )
}

const BARSMarksScreen: React.FC<{navigation: any, route: any}> =(props) => {
    const {colors} = useTheme()

    return (
      <SafeAreaView edges={['left', 'right', 'bottom']} style={[Styles.mainView,{backgroundColor: colors.background}]}>
            <DrawerHeader {...props} title={'Оценки'}/>
            <Body {...props}/>
      </SafeAreaView>
    )
}



export default BARSMainScreen


const Styles = StyleSheet.create({
    mainView:{
        alignItems: 'center',
        justifyContent: 'flex-start',
        flex: 1
    },
    listWrapper:{
        width: '100%',
        flex: 1
    },
    weekView:{
        paddingVertical: 12,
        width: '100%',
        alignItems: 'center',
        justifyContent: 'center'
    },
    weekViewText:{
        fontWeight: 'bold',
        fontSize: 20
    },
    disciplineView: {
        flexDirection: 'row',
        width: '92%',
        maxWidth: 780,
        alignSelf: 'center',
        borderRadius: 7,
        padding: 8,
        marginVertical: 6, // добавил разделитель между карточками
        alignItems: 'stretch',
    },

    infoWrapper: {
        flex: 1, // тянется на всё доступное место
        flexDirection: 'column',
        justifyContent: 'flex-start',
        paddingRight: '2%'
    },
    passUpText:{
        paddingLeft: '1.2%',
        // paddingVertical: '1%',
        paddingBottom: '1%'
    },
    disciplineNameView:{
        marginBottom: '2%',
        width: '98%',
        // marginLeft: '2%',
        minHeight: 40,
        padding: '2%',
        borderRadius: 5,
        marginLeft: '1%'
    },
    teacherTypeWrapper: {
        flexDirection: 'row',
        justifyContent: 'space-between', // вместо space-evenly
        marginTop: 6,
    },

    teacherBtn: {
        borderRadius: 5,
        padding: 6,
        marginHorizontal: 2,
        alignItems: 'center',
        justifyContent: 'center',
    },

    assessmentText: {textAlign: 'center', fontWeight: 'bold'},
    courseworkCell: {alignItems: 'stretch', padding: 0, overflow: 'hidden'},
    courseworkRow: {flexGrow: 1, minHeight: 23, justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 3},
    courseworkSeparator: {borderTopWidth: StyleSheet.hairlineWidth},
    courseworkText: {fontSize: 12},
    markView: {
        width: 70, // фиксированная ширина, чтобы не давила левую часть
        alignItems: 'center',
        justifyContent: 'flex-start',
    },
    markColorView: {
        aspectRatio: 1,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 8,
        width: '100%', // заполняет всю ширину блока markView
        maxWidth: 60,
        marginVertical: 4,
    },
    mainMarkText: {
        textAlign: 'center',
        fontWeight: 'bold',
        fontSize: 18
    },
    markDotsView:{
        width: '100%',
        marginTop: '5%',
        flexDirection :'row',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        minHeight: 12
    },
    markDot:{
        alignSelf: 'center',
        height: 5,
        marginVertical: '2%',
        marginHorizontal: '2%',
        aspectRatio: 1,
        borderRadius: 50
    }
})
