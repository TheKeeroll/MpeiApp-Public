import {useSelector} from 'react-redux';
import {getAcademicStatus} from '../../API/AcademicStatus';
import type {BARSMarks} from '../../API/DataTypes';
import type {RootState} from '../../API/Redux/Store';
import BARSAPI from '../../Common/Globals';
import {useMoscowDate} from '../../Common/MoscowDate';

export function useAcademicStatus(marks: BARSMarks | null) {
  const date = useMoscowDate();
  const {status, data} = useSelector((state: RootState) => state.Schedule);
  const group = BARSAPI.CurrentData.student?.group?.trim().toLowerCase();
  const scheduleName = data?.scheduleName?.trim().toLowerCase();
  const personalSchedule = (data?.scheduleTarget?.type ?? 'group') === 'group'
    && (!scheduleName || scheduleName === group) ? data : undefined;
  return getAcademicStatus({
    date, marks, semester: BARSAPI.CurrentData.availableSemesters?.[0],
    schedule: personalSchedule, scheduleIsLive: status === 'LOADED',
  });
}
