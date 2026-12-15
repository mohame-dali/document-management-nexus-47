import React from 'react';
import { Handle, Position } from 'reactflow';
import PersonnelAvatar from '../hr/PersonnelAvatar';

interface PersonnelNodeProps {
  data: {
    _id: string;
    nom: string;
    prenom: string;
    poste: string;
    photo: string;
  };
}

const PersonnelNode: React.FC<PersonnelNodeProps> = ({ data }) => {
  return (
    <div className="bg-white border border-border rounded shadow-sm px-3 py-2 min-w-[180px] hover:border-primary hover:shadow-sm transition-all duration-200 cursor-pointer select-none">
      <Handle type="target" position={Position.Top} className="!bg-slate-200" />
      <div className="flex items-center gap-2">
        <PersonnelAvatar
          photo={data.photo}
          nom={data.nom}
          prenom={data.prenom}
          size="sm"
        />
        <div className="text-start min-w-0 flex-1">
          <p className="text-xs font-bold text-foreground truncate">
            {data.prenom} {data.nom}
          </p>
          {data.poste && (
            <p className="text-xs text-slate-700 truncate">{data.poste}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default PersonnelNode;
