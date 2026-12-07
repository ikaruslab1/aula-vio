'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { BarChart3, Layers, Users } from 'lucide-react';
import { useAuthTransition } from '@/components/transitions/AuthTransitionProvider';
import BranchedMenu, {
  type BranchedMenuItem,
} from '@/components/ui/BranchedMenu';

export interface NavSubjectSummary {
  id: string;
  name: string;
  group_code: string;
  semester: number;
}

interface DashboardBranchedNavProps {
  subjects: NavSubjectSummary[];
  activePath: string;
  isProfessor: boolean;
}

export function DashboardBranchedNav({
  subjects,
  activePath,
  isProfessor,
}: DashboardBranchedNavProps) {
  const router = useRouter();
  const { navigateWithTransition } = useAuthTransition();

  const items = useMemo<BranchedMenuItem[]>(() => {
    const subjectChildren = subjects.map((subj) => ({
      value: `/materias/${subj.id}`,
      label: subj.name,
      icon: <Layers className="h-3.5 w-3.5" />,
    }));

    const sections: BranchedMenuItem[] = [
      {
        label: 'Materias',
        value: '/materias',
        children: subjectChildren,
      },
    ];

    if (isProfessor) {
      sections.push({
        label: 'Herramientas docentes',
        children: [
          {
            value: '/profesor/estudiantes',
            label: 'Gestión de estudiantes',
            icon: <Users className="h-3.5 w-3.5" />,
          },
          {
            value: '/profesor/reportes',
            label: 'Historial y calificaciones',
            icon: <BarChart3 className="h-3.5 w-3.5" />,
          },
        ],
      });
    }

    return sections;
  }, [subjects, isProfessor]);

  return (
    <BranchedMenu
      items={items}
      defaultOpen={isProfessor ? [0, 1] : [0]}
      defaultActive={activePath}
      onSelect={(value) => {
        if (value && value !== activePath) {
          navigateWithTransition(value);
        }
      }}
      onHover={(value) => {
        if (value && value !== activePath) {
          router.prefetch(value);
        }
      }}
      color="#0a0a0a"
      accentColor="#0a0a0a"
      lineColor="#e5e5e5"
      mutedColor="#a3a3a3"
      width={340}
      rowHeight={22}
      indent={32}
      trunk={11}
      radius={7}
      lineWidth={1.5}
      fontSize={12}
      drawDuration={380}
      foldDuration={260}
      className="w-full"
    />
  );
}
